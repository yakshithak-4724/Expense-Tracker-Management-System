require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');
const crypto = require('crypto');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT) || 3306,
    waitForConnections: true,
    connectionLimit: 10
});


let guestUserId;

async function db(sql, params = []) {
    const [rows] = await pool.execute(sql, params);
    return rows;
}

// Create one permanent demo user automatically.
// No login or password is required to use the website.
async function initializeGuest() {
    const email = 'yakshitha.expensetracker@local';

    const users = await db(
        'SELECT user_id FROM users WHERE email = ?',
        [email]
    );

    if (users.length > 0) {
        guestUserId = users[0].user_id;
    } else {
        const result = await db(
            `INSERT INTO users (name, email, password)
             VALUES (?, ?, ?)`,
            [
                'Yakshitha',
                email,
                crypto.randomBytes(32).toString('hex')
            ]
        );

        guestUserId = result.insertId;
    }

    const defaults = [
        ['Food', 'expense'],
        ['Transport', 'expense'],
        ['Shopping', 'expense'],
        ['Bills', 'expense'],
        ['Health', 'expense'],
        ['Education', 'expense'],
        ['Salary', 'income'],
        ['Other Income', 'income']
    ];

    for (const [name, type] of defaults) {
        const existing = await db(
            `SELECT category_id FROM categories
             WHERE user_id = ? AND category_name = ? AND category_type = ?`,
            [guestUserId, name, type]
        );

        if (existing.length === 0) {
            await db(
                `INSERT INTO categories
                 (user_id, category_name, category_type)
                 VALUES (?, ?, ?)`,
                [guestUserId, name, type]
            );
        }
    }

    console.log('Expense Tracker database ready.');
}

// GET CATEGORIES
app.get('/api/categories', async (req, res) => {
    try {
        const rows = await db(
            `SELECT * FROM categories
             WHERE user_id = ?
             ORDER BY category_name`,
            [guestUserId]
        );

        res.json(rows);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ADD CATEGORY
app.post('/api/categories', async (req, res) => {
    try {
        const { category_name, category_type } = req.body;

        if (!category_name || !['income', 'expense'].includes(category_type)) {
            return res.status(400).json({
                message: 'Enter a valid category name and type.'
            });
        }

        const existing = await db(
            `SELECT category_id FROM categories
             WHERE user_id = ? AND category_name = ? AND category_type = ?`,
            [guestUserId, category_name.trim(), category_type]
        );

        if (existing.length > 0) {
            return res.status(400).json({
                message: 'This category already exists.'
            });
        }

        const result = await db(
            `INSERT INTO categories
             (user_id, category_name, category_type)
             VALUES (?, ?, ?)`,
            [guestUserId, category_name.trim(), category_type]
        );

        res.json({
            message: 'Category added successfully',
            category_id: result.insertId
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// GET TRANSACTIONS
app.get('/api/transactions', async (req, res) => {
    try {
        const rows = await db(
            `SELECT t.*, c.category_name
             FROM transactions t
             LEFT JOIN categories c ON t.category_id = c.category_id
             WHERE t.user_id = ?
             ORDER BY t.transaction_date DESC, t.transaction_id DESC`,
            [guestUserId]
        );

        res.json(rows);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ADD TRANSACTION
app.post('/api/transactions', async (req, res) => {
    try {
        const {
            category_id,
            amount,
            transaction_type,
            description,
            transaction_date
        } = req.body;

        if (
            !category_id ||
            !Number.isFinite(Number(amount)) ||
            Number(amount) <= 0 ||
            !['income', 'expense'].includes(transaction_type) ||
            !transaction_date
        ) {
            return res.status(400).json({
                message: 'Please enter valid transaction details.'
            });
        }

        const category = await db(
            `SELECT category_id FROM categories
             WHERE category_id = ? AND user_id = ? AND category_type = ?`,
            [category_id, guestUserId, transaction_type]
        );

        if (category.length === 0) {
            return res.status(400).json({
                message: 'Please select a valid category for this transaction.'
            });
        }

        await db(
            `INSERT INTO transactions
             (user_id, category_id, amount, transaction_type,
              description, transaction_date)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                guestUserId,
                category_id,
                Number(amount),
                transaction_type,
                description || '',
                transaction_date
            ]
        );

        res.json({ message: 'Transaction added successfully!' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// DELETE TRANSACTION
app.delete('/api/transactions/:id', async (req, res) => {
    try {
        await db(
            `DELETE FROM transactions
             WHERE transaction_id = ? AND user_id = ?`,
            [req.params.id, guestUserId]
        );

        res.json({ message: 'Transaction deleted successfully!' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// GET BUDGETS
app.get('/api/budgets', async (req, res) => {
    try {
        const rows = await db(
            `SELECT b.*, c.category_name
             FROM budgets b
             LEFT JOIN categories c ON b.category_id = c.category_id
             WHERE b.user_id = ?`,
            [guestUserId]
        );

        res.json(rows);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// ADD OR UPDATE BUDGET
app.post('/api/budgets', async (req, res) => {
    try {
        const { category_id, monthly_limit } = req.body;

        if (!category_id || !Number.isFinite(Number(monthly_limit)) ||
            Number(monthly_limit) <= 0) {
            return res.status(400).json({
                message: 'Enter a valid category and monthly limit.'
            });
        }

        const category = await db(
            `SELECT category_id FROM categories
             WHERE category_id = ? AND user_id = ? AND category_type = 'expense'`,
            [category_id, guestUserId]
        );

        if (category.length === 0) {
            return res.status(400).json({
                message: 'Select a valid expense category.'
            });
        }

        const existing = await db(
            `SELECT budget_id FROM budgets
             WHERE user_id = ? AND category_id = ?`,
            [guestUserId, category_id]
        );

        if (existing.length > 0) {
            await db(
                `UPDATE budgets SET monthly_limit = ?
                 WHERE budget_id = ? AND user_id = ?`,
                [Number(monthly_limit), existing[0].budget_id, guestUserId]
            );
        } else {
            await db(
                `INSERT INTO budgets (user_id, category_id, monthly_limit)
                 VALUES (?, ?, ?)`,
                [guestUserId, category_id, Number(monthly_limit)]
            );
        }

        res.json({ message: 'Budget saved successfully!' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// DASHBOARD SUMMARY
app.get('/api/summary', async (req, res) => {
    try {
        const totals = await db(
            `SELECT
                COALESCE(SUM(CASE WHEN transaction_type = 'income'
                    THEN amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN transaction_type = 'expense'
                    THEN amount ELSE 0 END), 0) AS expenses
             FROM transactions
             WHERE user_id = ?`,
            [guestUserId]
        );

        const categories = await db(
            `SELECT c.category_name,
                    COALESCE(SUM(t.amount), 0) AS total
             FROM categories c
             LEFT JOIN transactions t
                ON c.category_id = t.category_id
                AND t.user_id = c.user_id
                AND t.transaction_type = 'expense'
             WHERE c.user_id = ?
             GROUP BY c.category_id, c.category_name`,
            [guestUserId]
        );

        const income = Number(totals[0].income);
        const expenses = Number(totals[0].expenses);

        res.json({
            totalIncome: income,
            totalExpense: expenses,
            balance: income - expenses,
            categories
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// START SERVER
async function startServer() {
    try {
        await initializeGuest();

        app.listen(3000, () => {
            console.log('Server running at http://localhost:3000');
        });
    } catch (err) {
        console.error('Database startup error:', err.message);
    }
}

startServer();
