import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SoundAudition } from "@/components/dev/sound-audition";

export const metadata: Metadata = {
  title: "Sound Lab | Krikbuzz Live",
  description: "Audition and tune Krikbuzz Live Web Audio sound effects.",
};

export default function SoundLabPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  return <SoundAudition />;
}
