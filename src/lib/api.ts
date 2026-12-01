import { NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "./session";

export function jsonError(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export async function apiUser(): Promise<SessionUser | null> {
  return getSessionUser();
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
