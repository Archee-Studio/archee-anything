"use client";

import { useEffect } from "react";

import { mountCloudflareAnalytics } from "@/lib/analytics";

export function AnalyticsBeacon() {
  useEffect(() => {
    mountCloudflareAnalytics(document);
  }, []);

  return null;
}
