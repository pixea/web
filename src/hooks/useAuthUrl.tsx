import { usePathname, useSearchParams } from "next/navigation";

const useAuthUrl = () => {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  if (pathname.includes("/auth")) return "/auth";

  return {
    pathname: "/auth" as const,
    query: { redirect: search ? pathname + "?" + search : pathname },
  };
};

export default useAuthUrl;
