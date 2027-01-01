"use client";

import { useActionState } from "react";
import { Records, RecordActions, RecordDates } from "../orders/records";
import { useTranslations } from "next-intl";

import { User } from "@/db/schema";
import { accountRoles } from "@/components/account-role";
import { Status } from "@/components/workspace-ui";
import { useActionToast } from "@/components/toast/toast";

import { deleteUserAction } from "./actions";
import { ActionState } from "@/lib/utils";

type Row = Pick<
  User,
  "id" | "email" | "role" | "name" | "company" | "created" | "updated"
> & { verified: Date | null; photographer: boolean | null };

const UsersTable = ({ users }: { users: Row[] }) => {
  const t = useTranslations("Users");
  const header = useTranslations("Header.role");

  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteUserAction,
    {} as ActionState,
  );
  useActionToast(deleteState);

  return (
    <>
      <Records
        items={users}
        search={(user) =>
          [
            user.name,
            user.email,
            user.company,
            t(user.role),
            user.photographer ? t("professional") : "",
          ].join(" ")
        }
        columns={[t("name"), t("role"), t("updated"), t("actions")]}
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
              <Status>
                {accountRoles(user.role, !!user.photographer)
                  .map((role) => header(role))
                  .join(" · ")}
              </Status>
              {!user.verified && (
                <span className="mt-1 block text-gray-11">
                  {t("unverified")}
                </span>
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
    </>
  );
};

export default UsersTable;
