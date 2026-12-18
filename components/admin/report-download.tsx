"use client";
import { Download } from "lucide-react";
import type { ReportRow } from "@/lib/data/reports";
import { toCsv, downloadCsv } from "@/lib/csv";
import { Button } from "@/components/ui/button";

export function ReportDownload({ rows, from, to }: { rows: ReportRow[]; from: string; to: string }) {
  return (
    <Button variant="outline" size="sm" className="h-9" data-testid="export-report" onClick={() => downloadCsv(`havnline-report-${from}-to-${to}.csv`, toCsv(
      ["Salesperson", "Calls", "Verified calls", "Moved to contacted", "Demos", "Trials", "Sales", "Commission earned", "Commission paid"],
      rows.map((r) => [r.name, r.calls, r.verified, r.contacted, r.demos, r.trials, r.sales, r.earned.toFixed(2), r.paid.toFixed(2)])
    ))}>
      <Download className="h-4 w-4" /> CSV
    </Button>
  );
}
