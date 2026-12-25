import { paidRoute } from "@/lib/x402";
import { diagnoseHandler } from "@/lib/services/verify-services";
export const { POST, GET } = paidRoute("diagnose", diagnoseHandler);
export const maxDuration = 60;
