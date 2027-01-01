import { PageHeading } from "@/components/workspace-ui";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import UsersTable from "./table";
import getDb from "@/db";
import { users as usersSchema, photographers } from "@/db/schema";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";

const UsersPage = async () => {
  const locale = await getLocale();
  const session = await auth();
  if (session?.user.role !== "admin") {
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/users`)}`);
  }

  const t = await getTranslations("Users");

  const users = await getDb()
    .select({
      id: usersSchema.id,
      name: usersSchema.name,
      company: usersSchema.company,
      email: usersSchema.email,
      role: usersSchema.role,
      created: usersSchema.created,
      updated: usersSchema.updated,
      verified: usersSchema.emailVerified,
      photographer: photographers.enabled,
    })
    .from(usersSchema)
    .leftJoin(photographers, eq(usersSchema.id, photographers.userId))
    .orderBy(desc(usersSchema.created));

  return (
    <Container className="w-full" mt="5">
      <PageHeading title={t("title")} />
      <UsersTable users={users} />
    </Container>
  );
};

export default UsersPage;
