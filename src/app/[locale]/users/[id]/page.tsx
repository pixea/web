import { PageHeading, Status } from "@/components/workspace-ui";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { users, customerPrices, photographers } from "@/db/schema";
import UserForm from "./form";
import Prices from "./prices";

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
  const account = await getDb().query.users.findFirst({
    where: eq(users.id, id),
    columns: { cart: false, created: false },
  });

  if (!account) {
    redirect("/users");
  }

  const { emailVerified, ...user } = account;
  const professional = !!(
    await getDb().query.photographers.findFirst({
      where: eq(photographers.userId, id),
      columns: { enabled: true },
    })
  )?.enabled;
  const prices = await getDb()
    .select({
      productId: customerPrices.productId,
      percent: customerPrices.percent,
      revision: customerPrices.revision,
    })
    .from(customerPrices)
    .where(eq(customerPrices.userId, id));
  const products = await getDb().query.products.findMany();
  const active = products.filter(
    (p) =>
      (emailVerified && p.status === "active") ||
      prices.some((rate) => rate.productId === p.id),
  );
  return (
    <Container className="w-full" mt="5">
      <PageHeading
        title={user.name || user.email || t("edit")}
        back={{ href: "/users", label: t("title") }}
        status={
          <Status>
            {t(
              user.role === "admin"
                ? "admin"
                : professional
                  ? "professional"
                  : "customer",
            )}
          </Status>
        }
      />
      <UserForm
        key={id}
        user={user}
        professional={professional}
        verified={!!emailVerified}
      />
      {(professional || prices.length > 0) && (
        <Prices
          key={"prices" + id}
          user={id}
          products={active}
          prices={prices}
          verified={!!emailVerified}
        />
      )}
    </Container>
  );
};

export default UserEditPage;
