window.addEventListener("pageshow", async () => {
    const res = await fetch("dashboard_api.php?action=data", { cache: "no-store" });
    if (res.status === 401) {
        window.location.replace("Loginpage.html");
    }
});
let lastDataJson = "";
let invChart = null;
let salesChart = null;
let costChart = null;
let currentUser = null;
let selectedLocationIds = [];
let currentItems = [];

async function loadDashboard(isAuto = false) {
    if (isAuto) {
        const active = document.activeElement;
        const isEditing = active && (active.tagName === "INPUT" || active.tagName === "SELECT");
        const hasOpenDropdown = document.querySelector(".loc-dropdown[open]");
        if (isEditing || hasOpenDropdown) return;
    }

    const range = document.getElementById("rangeSelect").value;
    const locParam = selectedLocationIds.join(",");
    const url = `dashboard_api.php?action=data&location_ids=${encodeURIComponent(locParam)}&range=${encodeURIComponent(range)}`;

    const res = await fetch(url, { cache: "no-store" });
    if (res.status === 401) {
        window.location.href = "Loginpage.html";
        return;
    }

    const rawText = await res.text();
    if (isAuto && rawText === lastDataJson) return;
    lastDataJson = rawText;

    const data = JSON.parse(rawText);
    currentUser = data.user;
    selectedLocationIds = (data.location_ids || []).map(Number);
    currentItems = data.items || [];

    document.getElementById("userBadge").textContent =
        `Signed in as ${currentUser.username} (${currentUser.role})`;

    renderLocationControls(data.locations || []);
    renderAlerts(data.items);
    renderInventoryTable(data.items);
    populateItemDropdowns(data.items);
    renderPendingTable(data.pending);
    renderCharts(data.items, data.sales, data.costs);
    renderManagerPanel(data.users || [], data.locations || []);
    renderRejectedAlerts(data.rejected || []);
    renderAlerts(data.items);
}

function renderLocationControls(locations) {
    const container = document.getElementById("locationControls");
    if (!container) return;

    if (locations.length <= 1) {
        const locName = locations[0]?.name || "Unassigned";
        container.innerHTML = `<span>Location: <strong>${locName}</strong></span>`;
        return;
    }

    const allChecked = selectedLocationIds.length === locations.length;
    container.innerHTML = `
        <span>Locations:</span>
        <label style="cursor:pointer;">
            <input type="checkbox" id="locAll" ${allChecked ? "checked" : ""}> All
        </label>
        ${locations.map(l => `
            <label style="cursor:pointer;">
                <input type="checkbox" class="loc-cb" value="${l.id}" ${selectedLocationIds.includes(Number(l.id)) ? "checked" : ""}>
                ${l.name}
            </label>
        `).join("")}
    `;

    document.getElementById("locAll")?.addEventListener("change", (e) => {
        selectedLocationIds = e.target.checked
            ? locations.map(l => Number(l.id))
            : (locations[0] ? [Number(locations[0].id)] : []);
        loadDashboard();
    });

    container.querySelectorAll(".loc-cb").forEach(cb => {
        cb.addEventListener("change", () => {
            const checked = Array.from(container.querySelectorAll(".loc-cb:checked")).map(c => Number(c.value));
            if (checked.length === 0) {
                cb.checked = true;
                return;
            }
            selectedLocationIds = checked;
            loadDashboard();
        });
    });
}

function renderAlerts(items) {
    const low = items.filter(i => parseFloat(i.quantity) <= parseFloat(i.low_threshold));
    const banner = document.getElementById("lowStockBanner");
    if (low.length > 0) {
        banner.style.display = "block";
        banner.innerHTML = `<strong>Low Stock Alert:</strong> ` +
            low.map(i =>
                `[${i.location_name}] ${i.name} (${i.quantity} ${i.unit}, threshold: ${i.low_threshold})`
            ).join(" | ");
    } else {
        banner.style.display = "none";
    }
}

function renderInventoryTable(items) {
    const isManager = currentUser.role === "manager";
    const tbody = document.getElementById("inventoryBody");
    tbody.innerHTML = items.map(i => {
        const isLow = parseFloat(i.quantity) <= parseFloat(i.low_threshold);
        const thresholdCell = isManager
            ? `<input type="number" step="0.01" min="0" value="${i.low_threshold}" style="width:70px;" onchange="updateThreshold(${i.id}, this.value)">`
            : i.low_threshold;

        return `<tr class="${isLow ? "low-row" : ""}">
            <td>${i.name}</td>
            <td>${i.type}</td>
            <td>${i.quantity} ${i.unit}</td>
            <td>${thresholdCell}</td>
            <td>$${parseFloat(i.cost_per_unit).toFixed(2)}</td>
            <td>${i.price !== null ? "$" + parseFloat(i.price).toFixed(2) : "-"}</td>
        </tr>`;
    }).join("") || `<tr><td colspan="6">No items at this location yet.</td></tr>`;
}

function populateItemDropdowns(items) {
    const stockSel = document.getElementById("stockItem");
    stockSel.innerHTML = items.map(i => `<option value="${i.id}">${i.name} (${i.type})</option>`).join("");

    const products = items.filter(i => i.type === "product");
    const saleSel = document.getElementById("saleItem");
    saleSel.innerHTML = products.map(i => `<option value="${i.id}">${i.name} ($${parseFloat(i.price || 0).toFixed(2)})</option>`).join("");
}

function renderPendingTable(pending) {
    const isManager = currentUser.role === "manager";
    const tbody = document.getElementById("pendingBody");
    tbody.innerHTML = pending.map(c => {
        let details = "";
        if (c.kind === "stock") details = `Delta: ${c.delta > 0 ? "+" : ""}${c.delta}`;
        else if (c.kind === "sale") details = `Qty Sold: ${c.qty}`;
        else if (c.kind === "item") details = `${c.proposed_type}, Qty: ${c.proposed_qty} ${c.proposed_unit}, Cost: $${c.proposed_cost}`;

        const actions = isManager
            ? `<button class="bb-btn-approve" onclick="decideChange(${c.id}, 'approved')">Approve</button>
               <button class="bb-btn-reject" onclick="decideChange(${c.id}, 'rejected')">Reject</button>`
            : `<em>Awaiting Manager</em>`;

        return `<tr>
            <td>${c.kind.toUpperCase()}</td>
            <td>${c.item_name}</td>
            <td>${details}</td>
            <td>${c.requested_by_name}</td>
            <td>${c.note || ""}</td>
            <td>${actions}</td>
        </tr>`;
    }).join("") || `<tr><td colspan="6">No pending requests.</td></tr>`;
}

function renderCharts(items, sales, costs) {
    if (invChart) invChart.destroy();
    if (salesChart) salesChart.destroy();
    if (costChart) costChart.destroy();

    invChart = new Chart(document.getElementById("inventoryChart"), {
        type: "bar",
        data: {
            labels: items.map(i => i.name),
            datasets: [{
                label: "Current Quantity",
                data: items.map(i => parseFloat(i.quantity)),
                backgroundColor: items.map(i =>
                    parseFloat(i.quantity) <= parseFloat(i.low_threshold) ? "#ef4444" : "#3b82f6"
                )
            }]
        },
        options: {
            plugins: {
                tooltip: {
                    callbacks: {
                        title: (tooltipItems) => {
                            const item = items[tooltipItems[0].dataIndex];
                            return `${item.name} — ${item.location_name}`;
                        },
                        label: (ctx) => {
                            const item = items[ctx.dataIndex];
                            return `Current Quantity: ${ctx.parsed.y} ${item.unit}`;
                        }
                    }
                }
            }
        }
    });

    salesChart = new Chart(document.getElementById("salesChart"), {
        type: "line",
        data: {
            labels: sales.map(s => s.day),
            datasets: [{
                label: "Revenue ($)",
                data: sales.map(s => parseFloat(s.total)),
                borderColor: "#16a34a",
                tension: 0.25,
                fill: false
            }]
        }
    });

    costChart = new Chart(document.getElementById("costChart"), {
        type: "bar",
        data: {
            labels: costs.map(c => c.day),
            datasets: [{
                label: "Spending ($)",
                data: costs.map(c => parseFloat(c.total)),
                backgroundColor: "#f59e0b"
            }]
        }
    });
}

function renderManagerPanel(users, locations) {
    const panel = document.getElementById("managerPanel");
    if (!panel) return;

    if (currentUser.role !== "manager") {
        panel.style.display = "none";
        return;
    }
    panel.style.display = "block";

    const tbody = document.getElementById("usersBody");
    tbody.innerHTML = users.map(u => {
        const assigned = (u.location_ids || (u.location_id ? [u.location_id] : [])).map(Number);
        const selectedNames = locations
            .filter(l => assigned.includes(Number(l.id)))
            .map(l => l.name);
        const summaryText = selectedNames.length ? selectedNames.join(", ") : "Unassigned";

        const locCheckboxes = locations.map(l => `
            <label style="display:flex; align-items:center; gap:6px; padding:4px 8px; cursor:pointer; white-space:nowrap;">
                <input type="checkbox"
                       class="user-loc-${u.id}"
                       value="${l.id}"
                       data-name="${l.name}"
                       ${assigned.includes(Number(l.id)) ? "checked" : ""}
                       onchange="updateLocSummary(${u.id})">
                ${l.name}
            </label>
        `).join("") || `<div style="padding:4px 8px;"><em>No locations</em></div>`;

        return `<tr>
            <td>${u.username}</td>
            <td>${u.email}</td>
            <td>
                <select id="role-${u.id}">
                    <option value="employee" ${u.role === "employee" ? "selected" : ""}>Employee</option>
                    <option value="manager" ${u.role === "manager" ? "selected" : ""}>Manager</option>
                </select>
            </td>
            <td>
                <details class="loc-dropdown" style="position:relative; display:inline-block;">
                    <summary id="loc-summary-${u.id}" style="cursor:pointer; padding:6px 10px; border:1px solid #ccc; border-radius:6px; list-style:none; min-width:160px;">
                        ${summaryText} &#9662;
                    </summary>
                    <div style="position:absolute; z-index:20; background:#fff; color:#222; border:1px solid #ccc; border-radius:6px; padding:6px; margin-top:4px; box-shadow:0 4px 10px rgba(0,0,0,0.15); min-width:180px;">
                        ${locCheckboxes}
                    </div>
                </details>
            </td>
            <td>
                <button class="bb-btn" type="button" onclick="saveUser(${u.id})">Save</button>
                ${u.role === "employee" ? `<button class="bb-btn-reject" type="button" onclick="deleteUser(${u.id}, '${u.username}')">Remove</button>` : ""}
            </td>
        </tr>`;
    }).join("");
}

function updateLocSummary(userId) {
    const checked = Array.from(document.querySelectorAll(`.user-loc-${userId}:checked`));
    const names = checked.map(cb => cb.dataset.name);
    const summary = document.getElementById(`loc-summary-${userId}`);
    if (summary) {
        summary.innerHTML = `${names.length ? names.join(", ") : "Unassigned"} &#9662;`;
    }
}

async function postApi(action, payload) {
    const res = await fetch(`dashboard_api.php?action=${encodeURIComponent(action)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
        alert(data.error || "Request failed");
        return false;
    }
    await loadDashboard();
    return true;
}

async function saveUser(userId) {
    const role = document.getElementById(`role-${userId}`).value;
    const location_ids = Array.from(document.querySelectorAll(`.user-loc-${userId}:checked`))
        .map(cb => Number(cb.value));

    const ok = await postApi("update_user", { user_id: userId, role, location_ids });
    if (ok) alert("User updated!");
}

async function deleteUser(userId, username) {
    if (!confirm(`Remove employee "${username}"? This cannot be undone.`)) return;
    const ok = await postApi("delete_user", { user_id: userId });
    if (ok) alert(`${username} has been removed.`);
}

async function updateThreshold(itemId, low_threshold) {
    await postApi("update_threshold", { item_id: itemId, low_threshold });
}

async function decideChange(changeId, decision) {
    let reason = "";
    if (decision === "rejected") {
        reason = prompt("Reason for rejection (optional):") || "";
    }
    await postApi("decide_change", { change_id: changeId, decision, reason });
}

document.getElementById("rangeSelect").addEventListener("change", () => {
    loadDashboard();
});

document.getElementById("locationForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nameInput = document.getElementById("newLocationName");
    const ok = await postApi("add_location", { name: nameInput.value });
    if (ok) nameInput.value = "";
});

document.getElementById("stockForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ok = await postApi("request_change", {
        kind: "stock",
        location_id: selectedLocationIds[0],
        item_id: document.getElementById("stockItem").value,
        delta: document.getElementById("stockDelta").value,
        note: document.getElementById("stockNote").value
    });
    if (ok) e.target.reset();
});

document.getElementById("saleForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ok = await postApi("request_change", {
        kind: "sale",
        location_id: selectedLocationIds[0],
        item_id: document.getElementById("saleItem").value,
        qty: document.getElementById("saleQty").value,
        note: document.getElementById("saleNote").value
    });
    if (ok) e.target.reset();
});

document.getElementById("newItemForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ok = await postApi("request_change", {
        kind: "item",
        location_id: selectedLocationIds[0],
        item_name: document.getElementById("newName").value,
        proposed_type: document.getElementById("newType").value,
        proposed_unit: document.getElementById("newUnit").value,
        proposed_qty: document.getElementById("newQty").value,
        proposed_cost: document.getElementById("newCost").value,
        proposed_price: document.getElementById("newPrice").value
    });
    if (ok) e.target.reset();
});
function renderRejectedAlerts(rejected) {
    const banner = document.getElementById("rejectedBanner");
    if (!banner) return;

    const dismissed = JSON.parse(localStorage.getItem("bb_dismissed_rejections") || "[]");
    const visible = rejected.filter(r => !dismissed.includes(Number(r.id)));

    if (visible.length === 0) {
        banner.style.display = "none";
        return;
    }

    banner.style.display = "block";
    banner.innerHTML = visible.map(r => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin:4px 0;">
            <span>
                <strong>Request Rejected:</strong> [${r.location_name}] ${r.kind.toUpperCase()} — ${r.item_name}
                | <strong>Reason:</strong> ${r.reason || "No reason provided"}
            </span>
            <button type="button" class="bb-btn-reject" style="padding:2px 8px;" onclick="dismissRejection(${r.id})">Dismiss</button>
        </div>
    `).join("");
}

function dismissRejection(id) {
    const dismissed = JSON.parse(localStorage.getItem("bb_dismissed_rejections") || "[]");
    if (!dismissed.includes(id)) {
        dismissed.push(id);
        localStorage.setItem("bb_dismissed_rejections", JSON.stringify(dismissed));
    }
    loadDashboard();
}

function applyTheme(isLight) {
    document.body.classList.toggle("light-theme", isLight);
    const btn = document.getElementById("themeToggle");
    if (btn) btn.textContent = isLight ? "Dark Mode" : "Light Mode";
    Chart.defaults.color = isLight ? "#2c1a10" : "#f5e6cc";
    Chart.defaults.borderColor = isLight ? "rgba(44, 26, 16, 0.15)" : "rgba(245, 230, 204, 0.15)";
}

document.getElementById("themeToggle")?.addEventListener("click", () => {
    const isLight = !document.body.classList.contains("light-theme");
    localStorage.setItem("bb_theme", isLight ? "light" : "dark");
    applyTheme(isLight);
    loadDashboard();
});

applyTheme(localStorage.getItem("bb_theme") === "light");
loadDashboard();
setInterval(() => {
    if (!document.hidden) {
        loadDashboard(true);
    }
}, 5000);