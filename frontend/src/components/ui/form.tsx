"use client";

import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { Slot } from "@radix-ui/react-slot";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FormItemContextValue {
  id: string;
  descriptionId: string;
  messageId: string;
  error?: string;
}

const FormItemContext = React.createContext<FormItemContextValue | null>(null);

export function useFormField() {
  const context = React.useContext(FormItemContext);
  if (!context) {
    throw new Error("Form primitives must be used within <FormItem>");
  }
  return context;
}

/** Accessible Form root wrapper aligned with shadcn/ui form patterns. */
export const Form = React.forwardRef<HTMLFormElement, React.ComponentPropsWithoutRef<"form">>(
  ({ className, ...props }, ref) => (
    <form ref={ref} data-slot="form" className={cn("space-y-4", className)} {...props} />
  ),
);
Form.displayName = "Form";

/** Wrapper grouping a single validated field, label, description, and message. */
export function FormItem({
  className,
  error,
  controlId,
  ...props
}: React.ComponentProps<"div"> & {
  error?: string;
  controlId?: string;
}) {
  const generatedId = React.useId();
  const id = controlId ?? generatedId;

  return (
    <FormItemContext.Provider
      value={{
        id,
        descriptionId: `${id}-description`,
        messageId: `${id}-message`,
        error,
      }}
    >
      <div data-slot="form-item" className={cn("space-y-1.5", className)} {...props} />
    </FormItemContext.Provider>
  );
}

/** Field wrapper alias compatible with declarative field layouts. */
export function FormField({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

/** Accessible field label that highlights validation errors via context. */
export const FormLabel = React.forwardRef<
  React.ComponentRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, htmlFor, ...props }, ref) => {
  const field = React.useContext(FormItemContext);
  return (
    <Label
      ref={ref}
      data-slot="form-label"
      htmlFor={htmlFor ?? field?.id}
      className={cn(field?.error && "text-destructive", className)}
      {...props}
    />
  );
});
FormLabel.displayName = "FormLabel";

/** Connects a single form input control to FormItem ID and validation ARIA attributes. */
export function FormControl({ children }: { children: React.ReactNode }) {
  const field = React.useContext(FormItemContext);
  if (!field) {
    return <>{children}</>;
  }
  return (
    <Slot
      id={field.id}
      aria-invalid={field.error ? true : undefined}
      aria-describedby={field.error ? `${field.descriptionId} ${field.messageId}` : field.descriptionId}
    >
      {children}
    </Slot>
  );
}

/** Helper description linked via aria-describedby. */
export function FormDescription({ className, ...props }: React.ComponentProps<"p">) {
  const field = React.useContext(FormItemContext);
  return (
    <p
      id={field?.descriptionId}
      data-slot="form-description"
      className={cn("text-[11px] text-muted-foreground", className)}
      {...props}
    />
  );
}

/** Inline field-level validation error message. */
export function FormMessage({
  className,
  children,
  ...props
}: React.ComponentProps<"p">) {
  const field = React.useContext(FormItemContext);
  const body = children ?? field?.error;
  if (!body) return null;

  return (
    <p
      id={field?.messageId}
      data-slot="form-message"
      aria-live="polite"
      className={cn("text-[11px] font-medium text-destructive", className)}
      {...props}
    >
      {body}
    </p>
  );
}
