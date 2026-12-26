"use client";

import { useActionState } from "react";
import { Records, RecordActions, RecordDates } from "../orders/records";
import { Badge, Button } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";

import { User } from "@/db/schema";
import { Locales } from "@/i18n/locales";
import { ActionToasts } from "@/components/actionToasts";

import { deleteUserAction } from "./actions";
import { ActionState } from "@/lib/utils";

import { setPhotographer } from "../gallery/actions";

type Row = Pick<
  User,
  "id" | "email" | "role" | "name" | "company" | "created" | "updated"
> & { verified: Date | null; photographer: boolean | null };

const UsersTable = ({ users }: { users: Row[] }) => {
  const t = useTranslations("Users");
  const locale = useLocale() as Locales;

  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteUserAction,
    {} as ActionState,
  );

  return (
    <>
      <Records
        items={users}
        search={(user) =>
          [user.name, user.email, user.company, t(user.role)].join(" ")
        }
        columns={[
          t("name"),
          t("role"),
          t("photographer"),
          t("updated"),
          t("actions"),
        ]}
      >
        {(user) => (
          <>
            <td className="break-words [overflow-wrap:anywhere]">
              <strong className="text-base font-semibold">
                {user.name || user.email || user.id}
              </strong>
              {user.name && user.email && (
                <span className="block text-gray-11">{user.email}</span>
              )}
              {user.company && (
                <span className="block text-gray-11">{user.company}</span>
              )}
            </td>
            <td className="text-right sm:text-left">
              <Badge size="2" color={user.role === "admin" ? "blue" : "gray"}>
                {t(user.role)}
              </Badge>
            </td>
            <td className="col-span-2 flex items-center justify-between gap-2 sm:table-cell">
              <span className="font-medium sm:hidden">{t("photographer")}</span>
              {user.verified ? (
                <form
                  action={setPhotographer.bind(
                    null,
                    user.id,
                    !user.photographer,
                  )}
                >
                  <Button
                    variant="soft"
                    size={{ initial: "3", sm: "2" }}
                    type="submit"
                    onClick={(event) => {
                      if (
                        user.photographer &&
                        !window.confirm(
                          locale === "sk"
                            ? "Odobrať prístup a zrušiť všetky odkazy na galérie?"
                            : "Revoke access and disable every shared gallery link?",
                        )
                      )
                        event.preventDefault();
                    }}
                    color={user.photographer ? "red" : "blue"}
                    highContrast={!!user.photographer}
                  >
                    {user.photographer
                      ? locale === "sk"
                        ? "Odobrať prístup"
                        : "Revoke access"
                      : locale === "sk"
                        ? "Povoliť"
                        : "Approve"}
                  </Button>
                </form>
              ) : (
                <span className="text-gray-11">{t("unverified")}</span>
              )}
            </td>
            <RecordDates created={user.created} updated={user.updated} />
            <RecordActions
              name={user.name || user.email || user.id}
              href={{ pathname: "/users/[id]", params: { id: user.id } }}
              remove={deleteAction}
              pending={deletePending}
            />
          </>
        )}
      </Records>
      <ActionToasts state={deleteState} />
    </>
  );
};

export default UsersTable;
