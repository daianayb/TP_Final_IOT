# 🏥 Centro Médico San Martín — Sistema Automatizado de Turnos IoT

Sistema integral de gestión y autogestión de turnos médicos desarrollado como proyecto final para **Taller de IoT** (Tecnicatura Superior en Programación e Innovación Tecnológica — INCADE).

Combina una **interfaz web interactiva**, un **chatbot de WhatsApp** con máquina de estados, **orquestación mediante webhooks en n8n** (desplegado sobre DietPi), persistencia relacional en **PostgreSQL 15** y sincronización bidireccional con **Google Calendar API**.

---

## 🏗️ Arquitectura del Sistema

```text
┌─────────────────────────┐       ┌─────────────────────────┐
│     Portal Web (UI)     │       │   Bot WhatsApp (Node)   │
│       index.html        │       │ BuilderBot + Baileys    │
└────────────┬────────────┘       └────────────┬────────────┘
             │                                 │
             │        HTTP / JSON Webhooks     │
             └────────────────┬────────────────┘
                              ▼
             ┌─────────────────────────────────┐
             │       Orquestador: n8n          │
             │   (Docker sobre VM DietPi)      │
             └───────┬─────────────────┬───────┘
                     │                 │
        SQL Queries  │                 │  OAuth2 REST API
                     ▼                 ▼
      ┌──────────────────────┐   ┌──────────────────────────┐
      │    PostgreSQL 15     │   │   Google Calendar API    │
      │  (consultorio_iot)   │   │ (Creación / Eliminación) │
      └──────────────────────┘   └──────────────────────────┘
```

---

## ✨ Funcionalidades Principales

* **Canales Omnicanal Sincronizados:**
  * **Portal Web (`index.html`):** Landing institucional del Centro Médico San Martín con chat flotante integrado, validación en tiempo real (DNI de 7–8 dígitos, teléfono de ≥10 dígitos), botones rápidos de fechas/horarios y pantalla de resumen previa a la confirmación.
  * **Bot de WhatsApp (`app.js`):** Implementado con `@builderbot/bot` y `@builderbot/provider-baileys` mediante máquina de estados unificada, soporte para identificadores modernos `@lid` de WhatsApp y filtro de número autorizado para entornos de prueba.
* **Ciclo Completo de Gestión (CRUD de Turnos):**
  1. **Consulta de disponibilidad dinámica (`/webhook/disponibilidad`):** Filtra automáticamente los días reales de atención de cada profesional (Dra. Laura Martínez: Lun/Mié/Vie; Dr. Carlos Benítez: Mar/Jue; Dra. Sofía Gómez: Lun a Vie) y descarta horarios ya ocupados o pasados.
  2. **Reserva de turnos (`/webhook/agendar-turno`):** Registra o actualiza al paciente en PostgreSQL, inserta el turno con control de concurrencia y crea el evento correspondiente en Google Calendar guardando su `google_event_id`.
  3. **Consulta de turnos por DNI (`/webhook/consultar-turnos`):** Lista los turnos próximos confirmados del paciente.
  4. **Cancelación de turnos (`/webhook/cancelar-turno`):** Cambia el estado del turno a `CANCELADO` en PostgreSQL (liberando el cupo inmediatamente en la agenda) y elimina el evento asociado en Google Calendar.

---

## 🛠️ Stack Tecnológico

* **Frontend:** HTML5, CSS3, JavaScript (Vanilla Fetch API)
* **Backend / Bot WhatsApp:** Node.js, `@builderbot/bot` v1.5.2, `@builderbot/provider-baileys` v1.5.2, `axios`, `dotenv`
* **Orquestación IoT:** n8n (ejecutado en contenedor Docker sobre entorno virtualizado DietPi)
* **Base de Datos:** PostgreSQL 15 (`consultorio_iot`)
* **Integraciones Externas:** Google Calendar API (OAuth2)

---

## 📁 Estructura del Proyecto

```text
TP_Final_IOT/
├── index.html          # Portal web institucional + widget de chat conectado a n8n
├── app.js              # Bot de WhatsApp (BuilderBot) con máquina de estados
├── package.json        # Dependencias y metadatos del proyecto Node.js
├── README.md           # Documentación del proyecto
├── .gitignore          # Exclusión de node_modules, .env y bot_sessions
├── .env                # Variables de entorno (no versionado)
└── bot_sessions/       # Credenciales locales de sesión de WhatsApp (no versionado)
```

---

## ⚙️ Instalación y Configuración

### 1. Base de Datos (PostgreSQL)
Crear la base de datos `consultorio_iot` y ejecutar el esquema inicial junto con la restricción de integridad para evitar doble reserva:

```sql
CREATE TABLE profesionales (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  especialidad VARCHAR(100) NOT NULL
);

INSERT INTO profesionales (id, nombre, especialidad) VALUES
(1, 'Dra. Laura Martínez', 'Clínica General'),
(2, 'Dr. Carlos Benítez', 'Odontología'),
(3, 'Dra. Sofía Gómez', 'Pediatría');

CREATE TABLE pacientes (
  telefono VARCHAR(30) PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  dni VARCHAR(15) UNIQUE NOT NULL
);

CREATE TABLE turnos (
  id SERIAL PRIMARY KEY,
  telefono_paciente VARCHAR(30) REFERENCES pacientes(telefono),
  id_profesional INT REFERENCES profesionales(id),
  fecha_hora_inicio TIMESTAMP NOT NULL,
  estado VARCHAR(20) DEFAULT 'CONFIRMADO',
  google_event_id VARCHAR(255)
);

-- Evitar doble reserva activa en el mismo horario y profesional
CREATE UNIQUE INDEX uq_turno_activo 
ON turnos (id_profesional, fecha_hora_inicio) 
WHERE estado = 'CONFIRMADO';
```

### 2. Variables de Entorno (`.env`)
Crear un archivo `.env` en la raíz del proyecto:

```env
NUMERO_PRUEBA=5493764986758
N8N_URL_AGENDAR=http://127.0.0.1:5678/webhook/agendar-turno
N8N_URL_CONSULTAR=http://127.0.0.1:5678/webhook/consultar-turnos
N8N_URL_DISPONIBILIDAD=http://127.0.0.1:5678/webhook/disponibilidad
N8N_URL_CANCELAR=http://127.0.0.1:5678/webhook/cancelar-turno
PORT_API=3001
```

### 3. Ejecución del Bot de WhatsApp
```bash
npm install
node app.js
```
Al iniciar por primera vez, escanear el código QR desde **WhatsApp → Dispositivos vinculados** (o ingresar a `http://localhost:3001`).

### 4. Workflows en n8n
Configurar y publicar (`Published`) en n8n los cuatro endpoints bajo `/webhook/`:
* `POST /disponibilidad`
* `POST /agendar-turno`
* `POST /consultar-turnos`
* `POST /cancelar-turno`

Abrir `index.html` mediante un servidor local (por ejemplo, Live Server) para operar el portal web.

---

## 👩‍💻 Autoría

Desarrollado por **Daiana Yanel Bobadilla** — Posadas, Misiones, Argentina (2026).