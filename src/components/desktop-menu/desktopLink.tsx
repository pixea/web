import { forwardRef, ReactNode } from "react";
import * as NavigationMenu from "@radix-ui/react-navigation-menu";

import RoutingLink from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const DesktopLink = forwardRef<
  HTMLAnchorElement,
  { href: string; className?: string; children: ReactNode }
>(({ href, className, children, ...props }, forwardedRef) => {
  const pathname = usePathname();
  const isActive = href === pathname;

  return (
    <NavigationMenu.Link asChild active={isActive}>
      <RoutingLink
        href={href}
        className={cn("NavigationMenuLink", className)}
        {...props}
        ref={forwardedRef}
      >
        {children}
      </RoutingLink>
    </NavigationMenu.Link>
  );
});
DesktopLink.displayName = "DesktopLink";

export default DesktopLink;
