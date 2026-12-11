const pool = require('../../config/database');

function createNewsletterModel(database = pool) {
  async function subscribe(email, tokenHash) {
    const connection = await database.getConnection();
    let started = false;
    try {
      await connection.beginTransaction(); started = true;
      const [rows] = await connection.execute(
        `SELECT id, status,
          (last_confirmation_sent_at > DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 1 MINUTE)) AS recently_sent
         FROM newsletter_subscriptions WHERE email = ? LIMIT 1 FOR UPDATE`, [email],
      );
      const current = rows[0];
      if (current?.status === 'subscribed') {
        await connection.commit(); started = false;
        return { status: 'subscribed', subscriptionId: String(current.id), alreadySubscribed: true, shouldSend: false };
      }
      if (current && Number(current.recently_sent) === 1) {
        await connection.commit(); started = false;
        return { status: 'pending', alreadySubscribed: false, shouldSend: false, throttled: true };
      }
      if (current) {
        await connection.execute(
          `UPDATE newsletter_subscriptions SET status = 'pending', consent_at = CURRENT_TIMESTAMP,
            confirmed_at = NULL, confirmation_token_hash = ?,
            confirmation_expires_at = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 24 HOUR),
            last_confirmation_sent_at = CURRENT_TIMESTAMP, subscribed_at = NULL,
            unsubscribed_at = NULL WHERE id = ?`,
          [tokenHash, current.id],
        );
        await connection.commit(); started = false;
        return { status: 'pending', subscriptionId: String(current.id), alreadySubscribed: false, shouldSend: true };
      } else {
        const [result] = await connection.execute(
          `INSERT INTO newsletter_subscriptions
            (email, status, subscribed_at, consent_at, confirmation_token_hash, confirmation_expires_at, last_confirmation_sent_at)
           VALUES (?, 'pending', NULL, CURRENT_TIMESTAMP, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 24 HOUR), CURRENT_TIMESTAMP)`,
          [email, tokenHash],
        );
        await connection.commit(); started = false;
        return { status: 'pending', subscriptionId: String(result.insertId), alreadySubscribed: false, shouldSend: true };
      }
    } catch (error) {
      if (started) await connection.rollback().catch(() => {});
      if (error.code === 'ER_DUP_ENTRY') {
        return { status: 'pending', alreadySubscribed: false, shouldSend: false, throttled: true };
      }
      throw error;
    } finally { connection.release(); }
  }

  async function confirm(tokenHash) {
    const [result] = await database.execute(
      `UPDATE newsletter_subscriptions SET status = 'subscribed', subscribed_at = CURRENT_TIMESTAMP,
        confirmed_at = CURRENT_TIMESTAMP, confirmation_token_hash = NULL, confirmation_expires_at = NULL
       WHERE confirmation_token_hash = ? AND status = 'pending'
         AND confirmation_expires_at >= CURRENT_TIMESTAMP`, [tokenHash],
    );
    return result.affectedRows === 1;
  }

  async function addUnsubscribeToken(subscriptionId, tokenHash) {
    await database.execute(
      'INSERT INTO newsletter_unsubscribe_tokens (subscription_id, token_hash) VALUES (?, ?)',
      [subscriptionId, tokenHash],
    );
  }

  async function unsubscribe(tokenHash) {
    const connection = await database.getConnection();
    let started = false;
    try {
      await connection.beginTransaction(); started = true;
      const [rows] = await connection.execute(
        `SELECT id, subscription_id FROM newsletter_unsubscribe_tokens
         WHERE token_hash = ? AND used_at IS NULL LIMIT 1 FOR UPDATE`, [tokenHash],
      );
      if (!rows[0]) { await connection.rollback(); started = false; return false; }
      await connection.execute(
        `UPDATE newsletter_subscriptions SET status = 'unsubscribed', unsubscribed_at = CURRENT_TIMESTAMP,
          confirmation_token_hash = NULL, confirmation_expires_at = NULL WHERE id = ?`, [rows[0].subscription_id],
      );
      await connection.execute('UPDATE newsletter_unsubscribe_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ?', [rows[0].id]);
      await connection.commit(); started = false; return true;
    } catch (error) {
      if (started) await connection.rollback().catch(() => {});
      throw error;
    } finally { connection.release(); }
  }

  async function listSubscriptions({ status, q = '', page = 1, limit = 50 } = {}) {
    const where = [];
    const params = [];
    if (status) { where.push('status = ?'); params.push(status); }
    if (q) { where.push('email LIKE ?'); params.push(`%${q}%`); }
    const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
    const [countRows] = await database.execute(`SELECT COUNT(*) AS totalItems FROM newsletter_subscriptions${clause}`, params);
    const [items] = await database.execute(
      `SELECT CAST(id AS CHAR) AS id, email, status, consent_at AS consentAt,
        confirmed_at AS confirmedAt, subscribed_at AS subscribedAt, unsubscribed_at AS unsubscribedAt
       FROM newsletter_subscriptions${clause} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    const totalItems = Number(countRows[0]?.totalItems || 0);
    return { items, meta: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) } };
  }

  async function getSummary() {
    const [rows] = await database.execute(
      `SELECT status, COUNT(*) AS total FROM newsletter_subscriptions
       GROUP BY status ORDER BY status`,
    );
    return Object.fromEntries(rows.map((row) => [row.status, Number(row.total)]));
  }

  async function createCampaign(input, actorUserId) {
    const [result] = await database.execute(
      `INSERT INTO newsletter_campaigns (subject, body, created_by_user_id, status) VALUES (?, ?, ?, 'draft')`,
      [input.subject, input.body, actorUserId],
    );
    return String(result.insertId);
  }

  async function updateDraft(campaignId, changes) {
    const connection = await database.getConnection();
    let started = false;
    try {
      await connection.beginTransaction(); started = true;
      const [rows] = await connection.execute(
        'SELECT status FROM newsletter_campaigns WHERE id = ? LIMIT 1 FOR UPDATE', [campaignId],
      );
      if (!rows[0]) {
        await connection.rollback(); started = false;
        return { error: 'CAMPAIGN_NOT_FOUND' };
      }
      if (rows[0].status !== 'draft') {
        await connection.rollback(); started = false;
        return { error: 'CAMPAIGN_NOT_DRAFT' };
      }
      await connection.execute(
        'UPDATE newsletter_campaigns SET subject = ?, body = ? WHERE id = ?',
        [changes.subject, changes.body, campaignId],
      );
      await connection.commit(); started = false;
      return { id: String(campaignId) };
    } catch (error) {
      if (started) await connection.rollback().catch(() => {});
      throw error;
    } finally { connection.release(); }
  }

  async function getCampaign(campaignId) {
    const [rows] = await database.execute(
      `SELECT CAST(id AS CHAR) AS id, subject, body, status, recipient_count AS recipientCount,
        sent_count AS sentCount, uncertain_count AS uncertainCount, failed_count AS failedCount, skipped_count AS skippedCount,
        created_at AS createdAt, updated_at AS updatedAt, sent_at AS sentAt
       FROM newsletter_campaigns WHERE id = ? LIMIT 1`, [campaignId],
    );
    return rows[0] || null;
  }

  async function listCampaigns() {
    const [items] = await database.execute(
      `SELECT CAST(id AS CHAR) AS id, subject, status, recipient_count AS recipientCount,
        sent_count AS sentCount, uncertain_count AS uncertainCount, failed_count AS failedCount, skipped_count AS skippedCount,
        created_at AS createdAt, updated_at AS updatedAt, sent_at AS sentAt
       FROM newsletter_campaigns ORDER BY id DESC LIMIT 100`,
    );
    return items;
  }

  async function beginCampaign(campaignId, { maxRecipients = null } = {}) {
    const connection = await database.getConnection();
    let started = false;
    try {
      await connection.beginTransaction(); started = true;
      const [campaignRows] = await connection.execute(
        'SELECT id, subject, body, status FROM newsletter_campaigns WHERE id = ? LIMIT 1 FOR UPDATE', [campaignId],
      );
      const campaign = campaignRows[0];
      if (!campaign) { await connection.rollback(); started = false; return { error: 'CAMPAIGN_NOT_FOUND' }; }
      if (campaign.status !== 'draft') { await connection.rollback(); started = false; return { error: 'CAMPAIGN_NOT_DRAFT' }; }
      const [subscribers] = await connection.execute(
        `SELECT id, email FROM newsletter_subscriptions WHERE status = 'subscribed' ORDER BY id ASC FOR UPDATE`,
      );
      if (!subscribers.length) { await connection.rollback(); started = false; return { error: 'NO_SUBSCRIBED_RECIPIENTS' }; }
      if (Number.isInteger(maxRecipients) && maxRecipients >= 0 && subscribers.length > maxRecipients) {
        await connection.rollback(); started = false;
        return { error: 'CAMPAIGN_REQUIRES_QUEUE', recipientCount: subscribers.length };
      }
      for (const subscriber of subscribers) {
        await connection.execute(
          `INSERT INTO newsletter_campaign_recipients (campaign_id, subscription_id, recipient_email)
           VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
          [campaignId, subscriber.id, subscriber.email],
        );
      }
      await connection.execute(`UPDATE newsletter_campaigns SET status = 'sending', recipient_count = ? WHERE id = ?`, [subscribers.length, campaignId]);
      await connection.commit(); started = false;
      return { campaign, subscribers };
    } catch (error) {
      if (started) await connection.rollback().catch(() => {});
      throw error;
    } finally { connection.release(); }
  }

  async function prepareRecipient(campaignId, subscriptionId, email, tokenHash) {
    const connection = await database.getConnection();
    let started = false;
    try {
      await connection.beginTransaction(); started = true;
      const [subscriptions] = await connection.execute(
        `SELECT status FROM newsletter_subscriptions WHERE id = ? LIMIT 1 FOR UPDATE`, [subscriptionId],
      );
      if (subscriptions[0]?.status !== 'subscribed') {
        await connection.execute(
          `UPDATE newsletter_campaign_recipients SET status = 'skipped', last_error_code = 'unsubscribed_before_send'
           WHERE campaign_id = ? AND recipient_email = ? AND status = 'queued'`, [campaignId, email],
        );
        await connection.commit(); started = false;
        return false;
      }
      await connection.execute(
        'INSERT INTO newsletter_unsubscribe_tokens (subscription_id, token_hash) VALUES (?, ?)',
        [subscriptionId, tokenHash],
      );
      await connection.execute(
        `UPDATE newsletter_campaign_recipients SET status = 'sending', last_error_code = NULL
         WHERE campaign_id = ? AND recipient_email = ? AND status = 'queued'`, [campaignId, email],
      );
      await connection.commit(); started = false;
      return true;
    } catch (error) {
      if (started) await connection.rollback().catch(() => {});
      throw error;
    } finally { connection.release(); }
  }

  async function markRecipient(campaignId, email, status, errorCode = null) {
    await database.execute(
      `UPDATE newsletter_campaign_recipients SET status = ?, last_error_code = ?,
        sent_at = IF(? = 'sent', CURRENT_TIMESTAMP, sent_at)
       WHERE campaign_id = ? AND recipient_email = ?`, [status, errorCode, status, campaignId, email],
    );
  }

  async function completeCampaign(campaignId) {
    const [rows] = await database.execute(
      `SELECT COUNT(*) AS total_count, SUM(status = 'sent') AS sent_count,
        SUM(status = 'uncertain') AS uncertain_count, SUM(status = 'failed') AS failed_count,
        SUM(status = 'skipped') AS skipped_count, SUM(status = 'sending') AS sending_count
       FROM newsletter_campaign_recipients WHERE campaign_id = ?`, [campaignId],
    );
    const row = rows[0] || {};
    const summary = {
      recipientCount: Number(row.total_count || 0), sentCount: Number(row.sent_count || 0),
      uncertainCount: Number(row.uncertain_count || 0), failedCount: Number(row.failed_count || 0),
      skippedCount: Number(row.skipped_count || 0), sendingCount: Number(row.sending_count || 0),
    };
    const status = summary.uncertainCount || summary.failedCount || summary.sendingCount ? 'attention_required' : 'sent';
    await database.execute(
      `UPDATE newsletter_campaigns SET status = ?, sent_count = ?, uncertain_count = ?, failed_count = ?, skipped_count = ?,
        sent_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [status, summary.sentCount, summary.uncertainCount, summary.failedCount, summary.skippedCount, campaignId],
    );
    return { ...summary, status };
  }

  return {
    addUnsubscribeToken, beginCampaign, completeCampaign, confirm, createCampaign, getCampaign,
    getSummary, listCampaigns, listSubscriptions, markRecipient, prepareRecipient, subscribe, unsubscribe, updateDraft,
  };
}

module.exports = { createNewsletterModel };
