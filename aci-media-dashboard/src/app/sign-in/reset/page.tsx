import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Reset admin password" };

export default function ResetPage() {
  return (
    <div className="mx-auto max-w-md py-6 md:py-10">
      <Card>
        <CardContent>
          <ResetForm />
        </CardContent>
      </Card>
    </div>
  );
}
