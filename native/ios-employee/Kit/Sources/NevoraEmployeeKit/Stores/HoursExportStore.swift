import Foundation
import Observation

/// Builds the hours export as a file for the share sheet. The file lives in this app's temporary folder, protected
/// while the phone is locked, and is removed with `clear()` once the share sheet closes.
@MainActor @Observable
public final class HoursExportStore {
    public private(set) var exporting = false
    let app: AppModel
    let folder: URL

    public init(app: AppModel, folder: URL = FileManager.default.temporaryDirectory.appending(path: "hours-export", directoryHint: .isDirectory)) {
        self.app = app; self.folder = folder
    }

    /// Reads the CSV and writes it under the web's file name. Read only, so a dropped connection is simply an error to retry.
    public func export(_ request: HoursExportRequest) async -> Result<URL, APIError> {
        guard !exporting, request.problem == nil else { return .failure(.invalid) }
        exporting = true
        defer { exporting = false }
        do {
            let data = try await app.client.hoursExport(request)
            clear()
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let file = folder.appending(path: request.filename)
            try data.write(to: file, options: [.atomic, .completeFileProtection])
            return .success(file)
        } catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    /// Removes exported files from the phone.
    public func clear() { try? FileManager.default.removeItem(at: folder) }

    /// Removes any export left from an earlier run (the app was closed while a share sheet was open). Called at launch.
    public static func sweep(folder: URL = FileManager.default.temporaryDirectory.appending(path: "hours-export", directoryHint: .isDirectory)) {
        try? FileManager.default.removeItem(at: folder)
    }
}
