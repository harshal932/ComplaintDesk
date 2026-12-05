import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge conditional Tailwind CSS classes with shadcn/ui precedence handling. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
