// @ts-check
/**
 * @typedef {{requestId: string, actorId: string, expiresAt: number, service: string,
 *   operation: string, input: Record<string, import("npm:postgres@3.4.11").JSONValue>}} Read
 */
/**
 * @param {import("npm:postgres@3.4.11").TransactionSql} tx
 * @param {Read} q
 */
export async function executeRead(tx, q) {
  await tx`set local statement_timeout = '2500ms'`;
  await tx`set local lock_timeout = '750ms'`;
  // postgres.js serializes JSONB itself. Keep the input object intact until binding.
  const rows = await tx`select admin_read_private.execute_read(
    ${q.requestId}::uuid, ${q.actorId}::uuid, ${q.expiresAt}::bigint,
    ${q.service}::text, ${q.operation}::text, ${tx.json(q.input)}::jsonb
  ) as result`;
  return rows[0]?.result ?? null;
}
