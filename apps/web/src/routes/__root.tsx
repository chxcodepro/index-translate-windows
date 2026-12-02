import type { QueryClient } from "@tanstack/react-query";
import { HeadContent, Outlet, createRootRouteWithContext } from "@tanstack/react-router";

interface RouterContext {
  queryClient: QueryClient;
}
const RootLayout = () => (
  <>
    <HeadContent />
    <Outlet />
  </>
);
export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({ meta: [{ title: "Index Translate" }] }),
  component: RootLayout,
});
