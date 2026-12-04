const { createHash, randomBytes } = require('node:crypto');
const pool = require('../../config/database');

function createSupportRequestsModel(database = pool, { makeReferenceCode = () => `GDW-${randomBytes(6).toString('hex').toUpperCase()}` } = {}) {
  function findByIdempotencyKey(key, connection = database) {
    return connection.execute(
      `SELECT CAST(id AS CHAR) AS id, reference_code, request_fingerprint
       FROM support_requests WHERE request_idempotency_key = ? LIMIT 1`, [key],
    );
  }

  async function create(input) {
    const fingerprint = createHash('sha256').update(JSON.stringify({
      contactName: input.contactName,
      contactEmail: input.contactEmail,
      contactPhone: input.contactPhone || null,
      reference: input.reference || null,
      message: input.message,
    })).digest('hex');
    const [existingRows] = await findByIdempotencyKey(input.idempotencyKey);
    if (existingRows[0]) {
      if (existingRows[0].request_fingerprint !== fingerprint) return { error: 'IDEMPOTENCY_KEY_REUSED' };
      return { id: existingRows[0].id, referenceCode: existingRows[0].reference_code, replayed: true };
    }

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const referenceCode = makeReferenceCode();
      try {
        const [result] = await database.execute(
          `INSERT INTO support_requests
             (contact_name, contact_email, contact_phone, category, subject, reference_code, product_reference,
              privacy_consent_at, request_idempotency_key, request_fingerprint, message)
           VALUES (?, ?, ?, 'warranty', 'Yêu cầu hỗ trợ bảo hành', ?, ?, CURRENT_TIMESTAMP, ?, ?, ?)`,
          [input.contactName, input.contactEmail, input.contactPhone || null, referenceCode, input.reference || null,
            input.idempotencyKey, fingerprint, input.message],
        );
        return { id: String(result.insertId), referenceCode };
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') throw error;
        const [replayedRows] = await findByIdempotencyKey(input.idempotencyKey);
        if (replayedRows[0]) {
          if (replayedRows[0].request_fingerprint !== fingerprint) return { error: 'IDEMPOTENCY_KEY_REUSED' };
          return { id: replayedRows[0].id, referenceCode: replayedRows[0].reference_code, replayed: true };
        }
      }
    }
    throw new Error('Could not allocate a unique support reference code.');
  }

  async function listAdmin({ status, page = 1, limit = 50 } = {}) {
    const where = status ? 'WHERE r.status = ?' : '';
    const params = status ? [status] : [];
    const [countRows] = await database.execute(`SELECT COUNT(*) AS totalItems FROM support_requests r ${where}`, params);
    const [rows] = await database.execute(
      `SELECT CAST(r.id AS CHAR) AS id, r.contact_name AS contactName, r.contact_email AS contactEmail,
        r.contact_phone AS contactPhone, r.category, r.subject, r.reference_code AS referenceCode,
        r.message, r.status, r.admin_response AS adminResponse,
        r.product_reference AS productReference,
        CAST(r.responded_by_user_id AS CHAR) AS respondedByUserId,
        responder.full_name AS responderName, CAST(r.assigned_to_user_id AS CHAR) AS assignedToUserId,
        assignee.full_name AS assigneeName, r.created_at AS createdAt, r.updated_at AS updatedAt,
        r.responded_at AS respondedAt
       FROM support_requests r
       LEFT JOIN users responder ON responder.id = r.responded_by_user_id
       LEFT JOIN users assignee ON assignee.id = r.assigned_to_user_id
       ${where}
       ORDER BY r.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    const totalItems = Number(countRows[0]?.totalItems || 0);
    return {
      requests: rows,
      meta: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
    };
  }

  async function updateAdmin(requestId, actorUserId, changes) {
    const [existingRows] = await database.execute('SELECT id FROM support_requests WHERE id = ? LIMIT 1', [requestId]);
    if (!existingRows[0]) return null;
    if (changes.assignedToUserId) {
      const [users] = await database.execute(
        `SELECT id FROM users WHERE id = ? AND role IN ('admin', 'order_support_staff')
         AND account_status = 'active' LIMIT 1`, [changes.assignedToUserId],
      );
      if (!users[0]) return { error: 'SUPPORT_ASSIGNEE_INVALID' };
    }

    const sets = [];
    const params = [];
    if (changes.status !== undefined) { sets.push('status = ?'); params.push(changes.status); }
    if (changes.adminResponse !== undefined) {
      sets.push('admin_response = ?', 'responded_by_user_id = ?', 'responded_at = ?');
      params.push(changes.adminResponse, changes.adminResponse === null ? null : actorUserId, changes.adminResponse === null ? null : new Date());
      if (changes.adminResponse !== null) {
        sets.push('assigned_to_user_id = COALESCE(assigned_to_user_id, ?)');
        params.push(actorUserId);
      }
    }
    if (changes.assignedToUserId !== undefined) { sets.push('assigned_to_user_id = ?'); params.push(changes.assignedToUserId); }
    params.push(requestId);
    await database.execute(`UPDATE support_requests SET ${sets.join(', ')} WHERE id = ?`, params);
    const [rows] = await database.execute(
      `SELECT CAST(id AS CHAR) AS id, status, admin_response AS adminResponse,
        CAST(assigned_to_user_id AS CHAR) AS assignedToUserId, responded_at AS respondedAt
       FROM support_requests WHERE id = ? LIMIT 1`, [requestId],
    );
    return rows[0] || null;
  }

  return { create, listAdmin, updateAdmin };
}

module.exports = { createSupportRequestsModel };
