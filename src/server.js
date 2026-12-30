require('dotenv').config();
const express = require('express');
const pool = require('./db');
const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');
const path = require('path');

const createLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    message: {error: 'Kebanyakan request, coba lagi nanti'},
});

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/health', async (req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({
            status: 'ok'
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({
            status: 'Database error'
        });
    }
});

app.post('/links', createLimiter, async (req, res) => {
    const { url } = req.body || {};
    let parsed;

    try{
        parsed = new URL(url);
    } catch {
        return res.status(400).json({
            error: 'URL tidak valid'
        });
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
        return res.status(400).json({
            error: 'URL harus http atau https'
        });
    }

    try {
        const code = crypto.randomBytes(4).toString('base64url');
        const result = await pool.query(
            'INSERT INTO links (code, original_url) VALUES ($1, $2) RETURNING code, original_url', [code, parsed.href]
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({
            error: "Gagal menyimpan link"
        });
    }
});

app.get('/links/:code/stats', async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT code, original_url, clicks, created_at FROM links WHERE code = $1',
            [req.params.code]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({
                error: "link tidak ditemukan"
            });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({
            error: "Server error"
        });
    }
});

app.get('/:code', async (req, res) => {
    try {
        const result = await pool.query(
            'UPDATE links SET clicks = clicks + 1 WHERE code = $1 RETURNING original_url',
            [req.params.code]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({
                error: "Link tidak ditemukan"
            });
        }
        res.redirect(302, result.rows[0].original_url);
    } catch (err) {
        console.error(err);
        res.status(500).json({
            error: "Server error"
        });
    }
});



const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server berjalan di port ${PORT}`));