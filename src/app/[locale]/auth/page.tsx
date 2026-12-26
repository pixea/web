import { cookies } from "next/headers";
import { Container } from "@radix-ui/themes";

import { getTranslations } from "next-intl/server";

import { auth } from "@/auth";
import LogIn from "./login";
import Profile from "./account";

const AuthPage = async () => {
  const t = await getTranslations("Auth");

  const cookieStore = await cookies();

  const session = await auth();

  if (!session)
    return (
      <div className="flex w-full max-w-md flex-col gap-4 py-6 sm:py-12">
        <LogIn email={cookieStore.get("email")?.value} />
      </div>
    );

  return (
    <Container className="w-full" mt="4">
      <p className="flex items-center gap-2 text-sm text-[var(--muted)]">
        {t("my")} Pixea{" "}
        {session.user.role === "admin" && (
          <span className="rounded-full bg-[var(--tint)] px-2.5 py-0.5 font-semibold text-[var(--link)]">
            Admin
          </span>
        )}
      </p>
      <h1 className="mb-5 break-words">{session.user.name}</h1>
      <Profile session={session} />
    </Container>
  );
};

export default AuthPage;
