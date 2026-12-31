import AppIntents

struct CheckInIntent: AppIntent {
    static let title: LocalizedStringResource = "Check in for today"
    static let description = IntentDescription("Record today as checked in on Cairn.")
    static let openAppWhenRun = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        do {
            let result = try await CairnClient.checkIn()
            CairnClient.reloadWidgets()
            if result.created == false {
                return .result(dialog: "Already checked in today.")
            }
            return .result(dialog: "Checked in for \(result.day).")
        } catch CairnClientError.notSignedIn {
            CairnClient.reloadWidgets()
            return .result(dialog: "Sign in to Cairn first.")
        } catch {
            CairnClient.reloadWidgets()
            return .result(dialog: "Can't reach Cairn. Try again shortly.")
        }
    }
}
