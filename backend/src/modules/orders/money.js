function moneyToMinor(value) {
  const match = String(value ?? '').match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error('Database returned an invalid monetary amount.');
  return BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0');
}

function minorToMoney(value) {
  const amount = BigInt(value);
  return (amount / 100n).toString() + '.' + (amount % 100n).toString().padStart(2, '0');
}

module.exports = { minorToMoney, moneyToMinor };
