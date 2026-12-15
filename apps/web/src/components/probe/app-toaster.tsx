import { Toaster } from "@/components/ui/sonner";
import { useTheme } from "@/components/theme-provider";

export function AppToaster() {
  const { resolved } = useTheme();
  return <Toaster theme={resolved} position="bottom-left" />;
}
