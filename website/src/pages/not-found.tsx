import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-4xl font-extrabold tracking-tight text-ink">404</h1>
      <p className="mt-2 text-muted-foreground">
        This page is not part of the curriculum. The 404 fallback keeps deep links working on GitHub Pages — but this
        one really does not exist.
      </p>
      <Link to="/" className="mt-6 inline-block">
        <Button>Back to home</Button>
      </Link>
    </div>
  );
}
