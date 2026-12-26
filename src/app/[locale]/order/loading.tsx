import { Container } from "@radix-ui/themes";
import { PageSkeleton } from "@/components/shop/page-skeleton";

export default function Loading() {
  return (
    <Container className="w-full">
      <PageSkeleton />
    </Container>
  );
}
