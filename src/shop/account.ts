import { auth } from "@/auth";
import getDb from "@/db";
import { users } from "@/db/schema";
import { error, success } from "@/lib/utils";
import { eq } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { agree, withdraw } from "@/shop/consent";

async function agreeToReminders(id: string) {
  const t = await getTranslations("Reminders");
  await agree(
    getDb().$client,
    id,
    (await getLocale()) === "en" ? "en" : "sk",
    t("agree") + "\n" + t("note"),
  );
}

export const saveAccount = async (formData: FormData) => {
  const session = await auth();

  if (!session?.user?.id) {
    return error("forbidden");
  }

  const country = formData.get("country");

  try {
    await getDb()
      .update(users)
      .set({
        name: formData.get("name") as string,
        company: formData.get("company") as string,
        companyId: formData.get("companyId") as string,
        taxId: formData.get("taxId") as string,
        vatId: formData.get("vatId") as string,
        phone: formData.get("phone") as string,
        address: {
          street: (formData.get("street") as string) || undefined,
          additional: (formData.get("additional") as string) || undefined,
          zip: (formData.get("zip") as string) || undefined,
          city: (formData.get("city") as string) || undefined,
          country:
            !country || country === "none" ? undefined : (country as string),
        },
      })
      .where(eq(users.id, session.user?.id));
    // Act only on a change made here, so an old tab can't undo an opt-out.
    const wanted = formData.has("reminders");
    if (wanted !== formData.has("remindersBefore")) {
      if (wanted) await agreeToReminders(session.user.id);
      else await withdraw(getDb().$client, session.user.id);
    }
  } catch (e) {
    return error("error", e);
  }

  return success();
};
