const API = '/api';

let expensePieChart = null;

// API REQUEST FUNCTION
async function apiRequest(url, options = {}) {
    const response = await fetch(API + url, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Something went wrong');
    }

    return data;
}

// FORMAT CURRENCY
function money(amount) {
    return '₹' + Number(amount || 0).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

// SAFELY DISPLAY TEXT
function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

// FORMAT DATE
function formatDate(value) {
    if (!value) return '';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '';
    }

    return date.toLocaleDateString('en-IN');
}

// NAVIGATION
function showPage(pageId, clickedButton) {
    document.querySelectorAll('.page').forEach(page => {
        page.style.display = 'none';
    });

    document.getElementById(pageId).style.display = 'block';

    document.querySelectorAll('.navigation button').forEach(button => {
        button.classList.remove('active');
    });

    if (clickedButton) {
        clickedButton.classList.add('active');
    }

    if (pageId === 'homePage') {
        loadDashboard();
    }

    if (pageId === 'addPage') {
        loadCategories();
    }

    if (pageId === 'categoryPage') {
        loadCategories();
    }

    if (pageId === 'budgetPage') {
        loadCategories();
        loadBudgets();
    }

    if (pageId === 'transactionPage') {
        loadTransactions();
    }

    if (pageId === 'reportPage') {
        loadSummary();
    }
}

// DASHBOARD
async function loadDashboard() {
    try {
        await loadSummary();
        await loadRecentTransactions();
    } catch (error) {
        alert(error.message);
    }
}

// SUMMARY AND PIE CHART
async function loadSummary() {
    try {
        const data = await apiRequest('/summary');

        const income = Number(data.totalIncome);
        const expenses = Number(data.totalExpense);
        const balance = Number(data.balance);

        document.getElementById('totalIncome').textContent = money(income);

        document.getElementById('totalExpense').textContent = money(expenses);

        document.getElementById('balance').textContent = money(balance);

        // Category-wise expense report
        const categories = data.categories.filter(item =>
            Number(item.total) > 0
        );

        document.getElementById('report').innerHTML =
            categories.length
                ? categories.map(item => `
                    <p class="report-item">
                        <strong>${escapeHTML(item.category_name)}</strong>:
                        ${money(item.total)}
                    </p>
                `).join('')
                : '<p>No expenses recorded yet.</p>';

        // Draw pie chart only when Reports page is visible
        const reportPage = document.getElementById('reportPage');

        if (reportPage.style.display !== 'none') {
            drawExpenseChart(expenses, balance);
        }

    } catch (error) {
        alert(error.message);
    }
}

// DRAW PIE CHART
function drawExpenseChart(expenses, balance) {
    const canvas = document.getElementById('expensePieChart');

    if (!canvas) return;

    // A pie chart cannot display negative balance.
    const remaining = Math.max(balance, 0);

    if (expensePieChart) {
        expensePieChart.destroy();
    }

    const summary = document.getElementById('chartSummary');

    if (expenses === 0 && remaining === 0) {
        expensePieChart = null;

        summary.innerHTML =
            '<p>No income or expenses recorded yet.</p>';

        return;
    }

    summary.innerHTML = `
        <p style="color:#e53935;">
            <strong>Total Expenses:</strong> ${money(expenses)}
        </p>

        <p style="color:#2eaf62;">
            <strong>Remaining Balance:</strong> ${money(balance)}
        </p>

        ${balance < 0
            ? '<p style="color:#e53935;"><strong>Warning:</strong> Your expenses are greater than your income.</p>'
            : ''}
    `;

    if (typeof Chart === 'undefined') {
        summary.innerHTML +=
            '<p>Chart library could not load. Check your internet connection.</p>';
        return;
    }

    expensePieChart = new Chart(canvas, {
        type: 'pie',

        data: {
            labels: [
                'Total Expenses',
                'Remaining Balance'
            ],

            datasets: [{
                data: [
                    expenses,
                    remaining
                ],

                backgroundColor: [
                    '#e53935',
                    '#2eaf62'
                ],

                borderColor: '#ffffff',
                borderWidth: 3
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            plugins: {
                legend: {
                    position: 'bottom',

                    labels: {
                        padding: 20,
                        font: {
                            size: 14
                        }
                    }
                },

                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return context.label + ': ' +
                                money(context.raw);
                        }
                    }
                }
            }
        }
    });
}

// RECENT TRANSACTIONS
async function loadRecentTransactions() {
    const rows = await apiRequest('/transactions');

    const recent = rows.slice(0, 5);

    document.getElementById('recentTransactions').innerHTML =
        recent.length
            ? recent.map(item => `
                <tr>
                    <td>${formatDate(item.transaction_date)}</td>
                    <td>${escapeHTML(item.category_name)}</td>
                    <td>${escapeHTML(item.transaction_type)}</td>
                    <td>${money(item.amount)}</td>
                </tr>
            `).join('')
            : '<tr><td colspan="4">No transactions yet.</td></tr>';
}

// LOAD CATEGORIES
async function loadCategories() {
    try {
        const categories = await apiRequest('/categories');

        const list = document.getElementById('categoryList');

        list.innerHTML = categories.map(item => `
            <li>
                ${escapeHTML(item.category_name)}
                (${escapeHTML(item.category_type)})
            </li>
        `).join('');

        const budgetDropdown =
            document.getElementById('budgetCategory');

        const expenses = categories.filter(item =>
            item.category_type === 'expense'
        );

        budgetDropdown.innerHTML = expenses.length
            ? expenses.map(item => `
                <option value="${item.category_id}">
                    ${escapeHTML(item.category_name)}
                </option>
            `).join('')
            : '<option value="">No expense categories available</option>';

        return categories;

    } catch (error) {
        alert(error.message);
        throw error;
    }
}

// ADD CATEGORY
document.getElementById('categoryForm').addEventListener(
    'submit',
    async function(event) {
        event.preventDefault();

        try {
            await apiRequest('/categories', {
                method: 'POST',

                body: JSON.stringify({
                    category_name:
                        document.getElementById('categoryName').value.trim(),

                    category_type:
                        document.getElementById('categoryType').value
                })
            });

            alert('Category added successfully!');

            this.reset();

            await loadCategories();

        } catch (error) {
            alert(error.message);
        }
    }
);

// ADD TRANSACTION
document.getElementById('transactionForm').addEventListener(
    'submit',
    async function(event) {
        event.preventDefault();

        try {
            const type =
                document.getElementById('transactionType').value;

            const categoryName =
                document.getElementById('categoryNameForTransaction')
                    .value.trim();

            let categories = await loadCategories();

            let category = categories.find(item =>
                item.category_name.toLowerCase() ===
                    categoryName.toLowerCase() &&
                item.category_type === type
            );

            // Automatically create category if it does not exist
            if (!category) {
                await apiRequest('/categories', {
                    method: 'POST',

                    body: JSON.stringify({
                        category_name: categoryName,
                        category_type: type
                    })
                });

                categories = await loadCategories();

                category = categories.find(item =>
                    item.category_name.toLowerCase() ===
                        categoryName.toLowerCase() &&
                    item.category_type === type
                );
            }

            await apiRequest('/transactions', {
                method: 'POST',

                body: JSON.stringify({
                    category_id: category.category_id,

                    amount:
                        document.getElementById('amount').value,

                    transaction_type: type,

                    description:
                        document.getElementById('description').value,

                    transaction_date:
                        document.getElementById('transactionDate').value
                })
            });

            alert('Transaction saved successfully!');

            this.reset();

            document.getElementById('transactionDate').value =
                new Date().toISOString().slice(0, 10);

            await loadDashboard();

        } catch (error) {
            alert(error.message);
        }
    }
);

// ALL TRANSACTIONS
async function loadTransactions() {
    try {
        const rows = await apiRequest('/transactions');

        document.getElementById('transactionList').innerHTML =
            rows.length
                ? rows.map(item => `
                    <tr>
                        <td>${formatDate(item.transaction_date)}</td>

                        <td>${escapeHTML(item.category_name)}</td>

                        <td>${escapeHTML(item.transaction_type)}</td>

                        <td>${escapeHTML(item.description || '')}</td>

                        <td>${money(item.amount)}</td>

                        <td>
                            <button
                                class="delete-button"
                                onclick="deleteTransaction(${Number(item.transaction_id)})">
                                Delete
                            </button>
                        </td>
                    </tr>
                `).join('')
                : '<tr><td colspan="6">No transactions found.</td></tr>';

    } catch (error) {
        alert(error.message);
    }
}

// DELETE TRANSACTION
async function deleteTransaction(id) {
    if (!confirm('Are you sure you want to delete this transaction?')) {
        return;
    }

    try {
        await apiRequest('/transactions/' + id, {
            method: 'DELETE'
        });

        alert('Transaction deleted successfully!');

        await loadTransactions();
        await loadDashboard();

    } catch (error) {
        alert(error.message);
    }
}

// ADD OR UPDATE BUDGET
document.getElementById('budgetForm').addEventListener(
    'submit',
    async function(event) {
        event.preventDefault();

        try {
            await apiRequest('/budgets', {
                method: 'POST',

                body: JSON.stringify({
                    category_id:
                        document.getElementById('budgetCategory').value,

                    monthly_limit:
                        document.getElementById('monthlyLimit').value
                })
            });

            alert('Budget saved successfully!');

            this.reset();

            await loadBudgets();

        } catch (error) {
            alert(error.message);
        }
    }
);

// DISPLAY BUDGETS
async function loadBudgets() {
    try {
        const budgets = await apiRequest('/budgets');

        document.getElementById('budgetList').innerHTML =
            budgets.length
                ? budgets.map(item => `
                    <div class="budget-item">
                        <strong>${escapeHTML(item.category_name)}</strong>

                        <p>
                            Monthly Limit:
                            ${money(item.monthly_limit)}
                        </p>
                    </div>
                `).join('')
                : '<p>No budgets added yet.</p>';

    } catch (error) {
        alert(error.message);
    }
}

// INITIALIZE WEBSITE
document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('transactionDate').value =
        new Date().toISOString().slice(0, 10);

    await loadDashboard();
});