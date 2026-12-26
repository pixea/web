import { cn } from "@/lib/utils";
import { Flex, FlexProps } from "@radix-ui/themes";

const BottomBar = ({ children, className, ...props }: FlexProps) => {
  return (
    <Flex
      direction="row"
      justify="between"
      align="center"
      position="sticky"
      bottom="2"
      p="4"
      my="4"
      className={cn("z-[1] rounded-[1.25rem] border border-[var(--line)] bg-[var(--page)] shadow-lg", className)}
      {...props}
    >
      {children}
    </Flex>
  );
};

export default BottomBar;
