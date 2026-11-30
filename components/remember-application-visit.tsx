"use client";

import { useEffect } from "react";
import { rememberApplicationVisit } from "@/lib/application-context";

export function RememberApplicationVisit({ job }: { job: string }) {
  useEffect(() => rememberApplicationVisit(job), [job]);
  return null;
}
