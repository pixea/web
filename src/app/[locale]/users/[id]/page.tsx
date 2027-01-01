import { can, assignedRoles } from "@/lib/acl";
import { PageHeading, Status } from "@/components/workspace-ui";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { users, customerPrices } from "@/db/schema";
import { betaMember } from "@/mcp/oauth";
import UserForm from "./form";
import Prices from "./prices";

const UserEditPage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const locale = await getLocale();
  const session = await auth();
  if (!can(session?.user, "backOffice")) {
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/users`)}`);
  }

  const t = await getTranslations("Users");
  const role = await getTranslations("Header.role");

  const { id } = await params;
  const account = await getDb().query.users.findFirst({
    where: eq(users.id, id),
    columns: { cart: false, created: false, role: false },
  });

  if (!account) {
    redirect("/users");
  }

  const { emailVerified, ...user } = account;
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
            {assignedRoles(user.roles)
              .map((key) => role(key))
              .join(" · ")}
          </Status>
        }
      />
      <UserForm
        key={id}
        user={{ ...user, roles: assignedRoles(user.roles) }}
        verified={!!emailVerified}
        mcpBeta={await betaMember({ ...user, verified: !!emailVerified })}
      />
      <Prices
        key={"prices" + id}
        user={id}
        products={active}
        prices={prices}
        verified={!!emailVerified}
      />
    </Container>
  );
};

export default UserEditPage;
