/**
 * ============================================================
 * server.js - API REST Backend para Portal de Reportes BI
 * ============================================================
 * Tecnologías: Node.js + Express + mysql2 (Pool) + dotenv + cors
 * Seguridad: Consultas parametrizadas (prevención de SQL Injection)
 * ============================================================
 */

'use strict';

// ── Carga las variables de entorno ANTES de cualquier otra importación
require('dotenv').config();

const express  = require('express');
const cors     = require('cors');
const mysql    = require('mysql2/promise');

// ── Instancia de la aplicación
const app = express();

// ──────────────────────────────────────────────
// MIDDLEWARES GLOBALES
// ──────────────────────────────────────────────

// Permitir JSON en el cuerpo de las peticiones
app.use(express.json());

/**
 * Configuración de CORS
 * ► Cambia ALLOWED_ORIGIN en tu .env para definir desde qué dominio
 * frontend puede consumir esta API. En desarrollo funciona con *
 */
const corsOptions = {
    origin: process.env.ALLOWED_ORIGIN || '*',
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type'],
};
app.use(cors(corsOptions));

// ──────────────────────────────────────────────
// POOL DE CONEXIONES MySQL
// ──────────────────────────────────────────────
/**
 * Un Pool reutiliza conexiones en lugar de abrir/cerrar una por cada
 * petición HTTP, lo que mejora el rendimiento bajo carga concurrente.
 * Todas las credenciales provienen del archivo .env (NUNCA hardcodeadas).
 */
const pool = mysql.createPool({
    host:               process.env.DB_HOST,
    port:               Number(process.env.DB_PORT) || 3306,
    user:               process.env.DB_USER,
    password:           process.env.DB_PASSWORD,
    database:           process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit:    10,        // Máximo 10 conexiones simultáneas
    queueLimit:         0          // Sin límite de cola de espera
    // Nota: Configuración SSL eliminada para permitir conexión estándar a AWS
});

// Verificación de conexión al arrancar
pool.getConnection()
    .then(conn => {
        console.log('✅ Conexión exitosa con MySQL en AWS');
        conn.release(); // Liberar conexión de vuelta al pool
    })
    .catch(err => {
        console.error('❌ Error al conectar con MySQL:', err.message);
        // Permite que el proceso continúe; las peticiones fallarán individualmente
    });

// ──────────────────────────────────────────────
// VALIDADOR DE CAMPOS (Función reutilizable)
// ──────────────────────────────────────────────
/**
 * Verifica que el objeto tenga todos los campos requeridos y sean strings.
 * @param {Object} body      - Objeto req.body
 * @param {string[]} campos  - Nombres de los campos obligatorios
 * @returns {string|null}    - Mensaje de error o null si todo está bien
 */
function validarCampos(body, campos) {
    for (const campo of campos) {
        if (!body[campo] || typeof body[campo] !== 'string' || body[campo].trim() === '') {
            return `El campo "${campo}" es obligatorio y debe ser un texto no vacío.`;
        }
    }
    return null;
}

// ──────────────────────────────────────────────
// ENDPOINTS
// ──────────────────────────────────────────────

/**
 * ► POST /api/registro-acceso
 * Registra en la base de datos que un usuario abrió un reporte.
 */
app.post('/api/registro-acceso', async (req, res) => {
    // 1. Validar que vengan todos los campos necesarios
    const errorValidacion = validarCampos(req.body, ['usuario', 'rol', 'reporte_visitado']);
    if (errorValidacion) {
        return res.status(400).json({ ok: false, mensaje: errorValidacion });
    }

    // 2. Extraer y sanear valores (trim)
    const { usuario, rol, reporte_visitado } = req.body;

    // 3. Consulta parametrizada (los ? evitan SQL Injection)
    const sql = `
        INSERT INTO registro_accesos (usuario, rol, reporte_visitado)
        VALUES (?, ?, ?)
    `;

    try {
        const [result] = await pool.execute(sql, [
            usuario.trim(),
            rol.trim(),
            reporte_visitado.trim()
        ]);

        return res.status(201).json({
            ok:      true,
            mensaje: 'Acceso registrado correctamente.',
            id:      result.insertId,
        });

    } catch (err) {
        console.error('[POST /api/registro-acceso] Error MySQL:', err.message);
        return res.status(500).json({
            ok:      false,
            mensaje: 'Error interno del servidor al registrar el acceso.',
        });
    }
});

/**
 * ► GET /api/registros
 * Devuelve todos los registros de acceso, ordenados del más reciente al más antiguo.
 * Solo debería consumirse desde el Panel de Administrador del frontend.
 */
app.get('/api/registros', async (req, res) => {
    const sql = `
        SELECT id, fecha_hora, usuario, rol, reporte_visitado
        FROM registro_accesos
        ORDER BY fecha_hora DESC
        LIMIT 500
    `;

    try {
        const [rows] = await pool.execute(sql);

        return res.status(200).json({
            ok:    true,
            total: rows.length,
            datos: rows,
        });

    } catch (err) {
        console.error('[GET /api/registros] Error MySQL:', err.message);
        return res.status(500).json({
            ok:      false,
            mensaje: 'Error interno al consultar los registros.',
        });
    }
});

// ──────────────────────────────────────────────
// RUTA DE SALUD (Healthcheck)
// ──────────────────────────────────────────────
app.get('/api/health', (req, res) => {
    res.status(200).json({ ok: true, mensaje: 'Servidor en línea 🟢', timestamp: new Date() });
});

// ──────────────────────────────────────────────
// ARRANQUE DEL SERVIDOR
// ──────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`);
    console.log(`   Origen CORS permitido: ${process.env.ALLOWED_ORIGIN || '*'}`);
});