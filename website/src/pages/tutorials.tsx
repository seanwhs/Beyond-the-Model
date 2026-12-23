import { DocSection } from "@/components/doc-section";

export function TutorialsPage() {
  return (
    <DocSection
      kind="tutorials"
      basePath="/tutorials"
      heading="Engineering Tutorial Series"
      intro="Nine parts, one runnable system: TypeScript 5.x on Node 22, zero API keys, every step verified. Each part follows the same rhythm — the target, the concept, the implementation, the verification."
    />
  );
}
