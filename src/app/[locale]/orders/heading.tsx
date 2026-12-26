import type { ReactNode } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { Heading } from "@radix-ui/themes";
import { Link } from "@/i18n/navigation";

export default function StaffHeading({
  back,
  title,
  children,
}: {
  back?: {
    href: "/products" | "/users" | "/orders" | "/orders/attention";
    label: string;
  };
  title: string;
  children?: ReactNode;
}) {
  return (
    <header>
      {back && (
        <Link
          href={back.href}
          className="mb-2 inline-flex items-center gap-2 py-2 text-sm font-medium text-blue-11 hover:underline"
        >
          <ArrowLeftIcon className="size-4" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <Heading
          as="h1"
          size={{ initial: "7", sm: "8" }}
          className="min-w-0 [overflow-wrap:anywhere]"
        >
          {title}
        </Heading>
        {children}
      </div>
    </header>
  );
}
