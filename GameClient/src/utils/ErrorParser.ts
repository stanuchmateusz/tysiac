
export const ParseHubExcepion = (err: Error): string => {
    var e = err.message.split("HubException: ")
    if (e.length > 1) {
        return e[1]
    }
    return err.message;
}

export const MapErrorMessage = (errMessage: string): string => {
    switch (errMessage) {
        case "Room is full":
            return "Pokój jest pełny";
        case "Room not found":
            return "Pokój z takim kodem nie istnieje";
        case "Room requires a password":
            return "Pokój wymaga hasła";
        case "Invalid room password":
            return "Nieprawidłowe hasło do pokoju";
        case "Password too long":
            return "Hasło jest za długie (maksymalnie 32 znaki)";
        case "Only host can change room password":
            return "Tylko gospodarz może zmienić hasło do pokoju";
        case "Only host can view room password":
            return "Tylko gospodarz może zobaczyć hasło do pokoju";
        default:
            return errMessage;
    }
}