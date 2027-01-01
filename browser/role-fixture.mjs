// Use only with a disposable local shop.
export async function assignRole(db, id, role) {
  if (role === "customer") return;
  await db
    .prepare(
      "UPDATE user SET roles=json_insert(coalesce(roles,json_array('customer')),'$[#]',?) WHERE id=?",
    )
    .bind(role, id)
    .run();
  if (role === "photographer")
    await db
      .prepare("INSERT INTO photographer(userId) VALUES(?)")
      .bind(id)
      .run();
}
