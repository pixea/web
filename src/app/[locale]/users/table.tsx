"use client";

import { assignedRoles } from "@/lib/acl";
import { useActionState } from "react";
import { Records, RecordActions, RecordDates } from "../orders/records";
import { RoleBadges } from "@/components/account-role";
import { useTranslations } from "next-intl";

import { User } from "@/db/schema";

import { useActionToast } from "@/components/toast/toast";

import { deleteUserAction } from "./actions";
import { ActionState } from "@/lib/utils";

type Row = Pick<
  User,
  "id" | "email" | "roles" | "name" | "company" | "created" | "updated"
> & { verified: Date | null; mcpBeta: boolean };

const UsersTable = ({ users }: { users: Row[] }) => {
  const t = useTranslations("Users");
  const role = useTranslations("Header.role");
  const roles = (user: Row) => assignedRoles(user.roles);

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
            user.mcpBeta ? t("beta") : "",
            ...roles(user).map((key) => role(key)),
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
            <td className="col-span-2 sm:table-cell">
              <div className="flex flex-wrap gap-1.5">
                <RoleBadges roles={roles(user)} />
                {user.mcpBeta && (
                  <span className="rounded-full bg-[var(--tint)] px-2 py-0.5 text-sm font-medium text-blue-11">
                    {t("beta")}
                  </span>
                )}
              </div>
              {!user.verified && (
                <span className="mt-1 block text-sm text-gray-11">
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
