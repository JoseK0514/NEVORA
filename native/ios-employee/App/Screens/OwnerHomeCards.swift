import SwiftUI
import NevoraEmployeeKit

// "For you today" on Owner Home (mock v2, Direction B, Jose's pick on Dec 8, 2026): everything that needs the Owner in one
// ordered list. People waiting on an answer come first, marked amber; the Owner's own jobs follow, marked teal. A row
// leaves once it's done. Each row opens the exact place to act.

/// One thing for the Owner today.
struct OwnerTodo: Identifiable {
    enum Kind { case waiting, yours }
    enum Destination {
        case action(() -> Void)
        case push(OwnerHomePush)
    }
    let id: String
    let kind: Kind
    let title: Text
    var detail: String? = nil
    var count: Int? = nil
    var destination: Destination
}

/// Screens a row on Home pushes onto Home's own stack.
enum OwnerHomePush: Hashable, Identifiable {
    case claims, checklists, timecards(week: String)
    var id: String {
        switch self {
        case .claims: "claims"
        case .checklists: "checklists"
        case .timecards(let week): "timecards.\(week)"
        }
    }
}

/// The list, or one calm line when nothing waits.
struct OwnerForYouCard: View {
    /// What Home couldn't check. Either one keeps the card from saying "all caught up".
    struct Missing: Equatable {
        var requests = false
        var timecards = false
        /// The requests read failed on a refresh: the list shows the last ones that loaded, which may be out of date.
        var stale = false
        var any: Bool { requests || timecards || stale }
    }
    let todos: [OwnerTodo]
    var missing = Missing()
    let push: (OwnerHomePush) -> Void
    private var incomplete: Bool { missing.any }

    var body: some View {
        VStack(alignment: .leading, spacing: NV.Space.cardGap) {
            if incomplete {
                InsetNote(icon: "warning", tone: .warning, title: missingTitle, detail: missingDetail)
                    .card(padding: 0)
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("owner.needs.incomplete")
                    .transition(.inPlace)
            }
            list
        }
    }

    private var missingTitle: Text {
        // A failed refresh keeps the last requests on screen, so it says they may be out of date (Codex RC audit, Dec 10).
        if missing.stale {
            return missing.timecards ? Text("Requests didn’t refresh, and last week’s timecards didn’t load.")
                                     : Text("Requests didn’t refresh, so these may be out of date.")
        }
        return switch (missing.requests, missing.timecards) {
        case (true, true): Text("Some requests and last week’s timecards didn’t load.")
        case (false, true): Text("Last week’s timecards didn’t load.")
        default: Text("Some requests didn’t load.")
        }
    }

    private var missingDetail: Text {
        missing.requests || missing.stale ? Text("Pull down to try again, or open Requests.") : Text("Pull down to try again, or open Timecards in More.")
    }

    @ViewBuilder private var list: some View {
        if todos.isEmpty && incomplete {
            EmptyView()
        } else if todos.isEmpty {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("You’re all caught up").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    Text("Requests, time fixes and timecards show up here.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                }
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                Icon("checkCircle", size: 22).foregroundStyle(NV.Color.green).accessibilityHidden(true)
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 14)
            .frame(minHeight: 64)
            .card(padding: 0)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("owner.needs.none")
            .transition(.inPlace)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("For you today")) {
                    Text(todos.count == 1 ? "1 thing" : "\(todos.count) things")
                        .font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
                        .contentTransition(.numericText())
                }
                ForEach(Array(todos.enumerated()), id: \.element.id) { index, todo in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 15) }
                    row(todo)
                }
            }
            .padding(.bottom, 4)
            .card(padding: 0)
            .motion(Motion.settle, value: todos.map(\.id))
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("owner.needs")
        }
    }

    @ViewBuilder private func row(_ todo: OwnerTodo) -> some View {
        switch todo.destination {
        case .action(let action):
            Button(action: action) { OwnerTodoRow(todo: todo) }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.needs.\(todo.id)")
        case .push(let screen):
            Button { push(screen) } label: { OwnerTodoRow(todo: todo) }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.needs.\(todo.id)")
        }
    }
}

/// A 3 pt bar in the row's colour (amber: someone's waiting; teal: your job), the title and detail, a count, a chevron.
struct OwnerTodoRow: View {
    let todo: OwnerTodo
    var body: some View {
        let waiting = todo.kind == .waiting
        HStack(spacing: 12) {
            RoundedRectangle(cornerRadius: 1.5).fill(waiting ? NV.Color.amber : NV.Color.teal).frame(width: 3).padding(.vertical, 2)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                todo.title.font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                if let detail = todo.detail {
                    Text(verbatim: detail).font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
                }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            if let count = todo.count {
                Text(verbatim: "\(count)")
                    .font(NV.Font.inter(13, .bold, relativeTo: .footnote)).monospacedDigit()
                    .foregroundStyle(waiting ? NV.Color.amber : NV.Color.teal)
                    .padding(.horizontal, 8).padding(.vertical, 3)
                    .frame(minWidth: 26)
                    .background(Capsule().fill(waiting ? NV.Color.amber50 : NV.Color.teal50))
                    .contentTransition(.numericText())
                    .accessibilityHidden(true) // Read as the row's value instead.
            }
            Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron).accessibilityHidden(true)
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .frame(minHeight: 62)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityValue(Text(verbatim: todo.count.map { "\($0)" } ?? ""))
        .transition(.inPlace)
    }
}
