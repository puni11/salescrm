"use client";

import AddTemplate from "@/component/AddTemplate";
import { useRouter } from "next/navigation";

export default function NewTemplatePage() {
  const router = useRouter();

  return (
    <AddTemplate
      onBack={() => router.push("/template")}
      onCreated={() => router.push("/template")}
    />
  );
}