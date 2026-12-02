import { Spinner } from "@windows-app/ui/components/spinner";

export const Loader = () => (
  <div className="text-muted-foreground flex justify-center pt-16">
    <Spinner />
  </div>
);
