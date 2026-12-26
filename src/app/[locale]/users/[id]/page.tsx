import StaffHeading from "../../orders/heading";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { users } from "@/db/schema";
import UserForm from "./form";

const UserEditPage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const locale = await getLocale();
  const session = await auth();
  if (session?.user.role !== "admin") {
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/users`)}`);
  }

  const t = await getTranslations("Users");

  const { id } = await params;
  const user = await getDb().query.users.findFirst({
    where: eq(users.id, id),
    columns: { cart: false, emailVerified: false, created: false },
  });

  if (!user) {
    redirect("/users");
  }

  return (
    <Container className="w-full" size="2" mt="5">
      <StaffHeading
        title={user.name || user.email || t("edit")}
        back={{ href: "/users", label: t("title") }}
      />
      <UserForm key={id} user={user} />
    </Container>
  );
};

export default UserEditPage;
