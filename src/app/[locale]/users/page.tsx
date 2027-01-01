import { PageHeading } from "@/components/workspace-ui";
import { can } from "@/lib/acl";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import UsersTable from "./table";
import getDb from "@/db";
import { users as usersSchema } from "@/db/schema";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { mcpMember } from "@/db/permissions";
import { desc, sql } from "drizzle-orm";

const UsersPage = async () => {
  const locale = await getLocale();
  const session = await auth();
  if (!can(session?.user, "backOffice")) {
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/users`)}`);
  }

  const t = await getTranslations("Users");

  const users = await getDb()
    .select({
      id: usersSchema.id,
      name: usersSchema.name,
      company: usersSchema.company,
      email: usersSchema.email,
      roles: usersSchema.roles,
      created: usersSchema.created,
      updated: usersSchema.updated,
      verified: usersSchema.emailVerified,
      mcpBeta: sql.raw(mcpMember).mapWith(Boolean),
    })
    .from(usersSchema)
    .orderBy(desc(usersSchema.created));

  return (
    <Container className="w-full" mt="5">
      <PageHeading title={t("title")} />
      <UsersTable users={users} />
    </Container>
  );
};

export default UsersPage;
