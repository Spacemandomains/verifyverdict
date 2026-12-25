import { paidRoute } from "@/lib/x402";
import { verifyHandler } from "@/lib/services/verify-services";
export const { POST, GET } = paidRoute("verify", verifyHandler);
export const maxDuration = 60;
