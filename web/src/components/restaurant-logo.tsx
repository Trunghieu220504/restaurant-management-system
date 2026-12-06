import { ConciergeBell } from "lucide-react";

export function RestaurantLogo({ large = false }: { large?: boolean }) {
    return (
        <ConciergeBell
            aria-hidden="true"
            size={large ? 42 : 32}
            strokeWidth={1.6}
            className={large ? undefined : "restaurant-logo"}
        />
    );
}
