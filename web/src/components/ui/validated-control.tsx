"use client";

import {
    useId,
    useLayoutEffect,
    useRef,
    useState,
    type ComponentPropsWithoutRef,
    type SyntheticEvent,
} from "react";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function validationMessage(field: Control) {
    const v = field.validity;
    if (v.badInput) return "Vui lòng nhập số hợp lệ.";
    if (v.valueMissing)
        return field instanceof HTMLSelectElement
            ? "Vui lòng chọn một mục."
            : "Vui lòng nhập thông tin vào ô này.";
    if (v.customError) return field.validationMessage;
    if (v.typeMismatch && field.type === "email")
        return "Nhập địa chỉ email hợp lệ, ví dụ ten@congty.vn.";
    if (v.patternMismatch)
        return field.title || "Nội dung chưa đúng định dạng.";
    if (v.tooShort)
        return `Cần ít nhất ${field.getAttribute("minlength")} ký tự.`;
    if (v.tooLong)
        return `Nhập tối đa ${field.getAttribute("maxlength")} ký tự.`;
    if (v.rangeUnderflow)
        return `Giá trị phải từ ${field.getAttribute("min")} trở lên.`;
    if (v.rangeOverflow)
        return `Giá trị tối đa là ${field.getAttribute("max")}.`;
    if (v.stepMismatch)
        return field.getAttribute("step") === "1"
            ? "Vui lòng nhập số nguyên."
            : `Giá trị phải theo bước ${field.getAttribute("step") || "1"}.`;
    return "";
}

function useFeedback<T extends Control>(
    props: {
        "aria-describedby"?: string;
        "aria-invalid"?: ComponentPropsWithoutRef<"input">["aria-invalid"];
        onBlur?: (event: React.FocusEvent<T>) => void;
        onInput?: React.DOMAttributes<T>["onInput"];
        onInvalid?: (event: React.InvalidEvent<T>) => void;
    },
    issue = "",
) {
    const id = useId();
    const ref = useRef<T>(null);
    const touched = useRef(false);
    const [message, setMessage] = useState("");
    function sync(field: T) {
        const blank =
            field.required &&
            field.value.length > 0 &&
            !field.value.trim() &&
            field.type !== "password";
        field.setCustomValidity(
            issue || (blank ? "Vui lòng nhập nội dung khác khoảng trắng." : ""),
        );
        if (touched.current) setMessage(validationMessage(field));
    }
    useLayoutEffect(() => {
        if (ref.current) sync(ref.current);
    });
    function update(event: SyntheticEvent<T>) {
        touched.current = true;
        sync(event.currentTarget);
    }
    return {
        props: {
            ref,
            onBlur: (event: React.FocusEvent<T>) => {
                props.onBlur?.(event);
                update(event);
            },
            onInvalid: (event: React.InvalidEvent<T>) => {
                props.onInvalid?.(event);
                update(event);
            },
            "aria-invalid": message ? true : props["aria-invalid"],
            "aria-describedby":
                [props["aria-describedby"], message && id]
                    .filter(Boolean)
                    .join(" ") || undefined,
        },
        onInput(event: React.InputEvent<T>) {
            props.onInput?.(event);
            update(event);
        },
        update,
        error: message && (
            <small id={id} role="alert" className="block text-sm text-red-700">
                {message}
            </small>
        ),
    };
}

export function ValidatedInput({
    issue,
    ...props
}: ComponentPropsWithoutRef<"input"> & { issue?: string }) {
    const {
        props: feedback,
        onInput,
        error,
    } = useFeedback<HTMLInputElement>(props, issue);
    return (
        <>
            <input {...props} {...feedback} onInput={onInput} />
            {error}
        </>
    );
}

export function ValidatedSelect({
    onChange,
    ...props
}: ComponentPropsWithoutRef<"select">) {
    const {
        props: feedback,
        update,
        error,
    } = useFeedback<HTMLSelectElement>(props);
    return (
        <>
            <select
                {...props}
                {...feedback}
                onChange={(event) => {
                    // An earlier input event can rerender a controlled select
                    // before React commits the selection in onChange.
                    onChange?.(event);
                    update(event);
                }}
            />
            {error}
        </>
    );
}

export function ValidatedTextarea(props: ComponentPropsWithoutRef<"textarea">) {
    const {
        props: feedback,
        onInput,
        error,
    } = useFeedback<HTMLTextAreaElement>(props);
    return (
        <>
            <textarea {...props} {...feedback} onInput={onInput} />
            {error}
        </>
    );
}
