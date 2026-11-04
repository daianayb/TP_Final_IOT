🏥 Asistente Automatizado de Turnos Médicos vía IoT & Webhooks

Sistema inteligente de gestión, reserva y sincronización de citas médicas en tiempo real, integrando mensajería conversacional vía WhatsApp, orquestación basada en eventos con n8n, Google Calendar API y persistencia relacional en MySQL.

📌 1. Descripción del Problema

La gestión de citas y reservas en consultorios médicos ambulatorios y clínicas suele estructurarse en procesos manuales que presentan ineficiencias críticas:

Saturación en canales de atención: En franjas horarias pico, la línea telefónica y los chats de WhatsApp colapsan, provocando demoras extensas en la confirmación de solicitudes.

Falta de disponibilidad 24/7: La mayor parte de los pacientes busca agendar citas fuera de su propio horario laboral (noches y fines de semana), momento en el que el personal administrativo no está disponible.

Superposición de citas y errores de carga humana: La doble asignación de turnos por desfasaje en planillas o calendarios aislados genera salas de espera abarrotadas y horas profesionales desaprovechadas.

Desincronización en tiempo real: Los cambios de agenda manuales demoran en verse reflejados en los calendarios personales de los médicos, dificultando el seguimiento operativo diario.

👥 2. ¿Quién Tiene el Problema? (Actores Afectados)

El Paciente: Padece fricción para reservar, largas esperas para una confirmación y falta de visibilidad inmediata sobre la disponibilidad horaria real.

El Personal Administrativo / Recepción: Invierte gran parte de su jornada laboral en tareas mecánicas y repetitivas de respuesta a mensajes, postergando la atención personalizada en sala.

Los Profesionales Médicos: Sufren ausentismo imprevisto (no-shows), vacíos en la agenda y desorganización de franjas de atención por falta de sincronización inmediata con sus dispositivos móviles.

La Administración del Consultorio: Pierde pacientes frente a centros con respuesta automática inmediata y enfrenta costos operativos elevados por ineficiencia de asignación.

🌐 3. ¿Por Qué una Solución IoT lo Resuelve?

Una arquitectura IoT (Internet of Things) aplicada a servicios médicos (Internet of Medical Services) resuelve esta problemática convirtiendo el agendamiento en un ecosistema distribuido basado en eventos, nodos de ingesta y actuadores en la nube:

Entrada ubicua de datos (Edge Input / Endpoint): El dispositivo móvil del paciente actúa como un nodo de entrada conectado a la red. El mensaje enviado por WhatsApp viaja mediante protocolos estándar de Internet (WebSockets / HTTP POST) sin requerir la instalación de aplicaciones adicionales ni hardware propietario.

Orquestador desacoplado y orientado a eventos (IoT Middleware): La plataforma de automatización (n8n) funciona como un concentrador de eventos (similar a un Gateway IoT). Recibe las peticiones HTTP vía Webhooks, ejecuta validaciones de solapamiento de horarios, normaliza formatos temporales y coordina las llamadas a los servicios externos de forma asíncrona.

Actuadores lógicos en la nube (Cloud Actuators): Mediante la API REST de Google Calendar, el evento se escribe en la infraestructura cloud y se replica en tiempo real en los dispositivos móviles, tablets o computadoras de los especialistas.

Persistencia y Trazabilidad: Cada interacción genera un registro estructurado en MySQL, permitiendo auditoría de estados, reportes y disponibilidad sin dependencia de intervención humana.

🛠️ Stack Tecnológico

Capa

Herramienta

Rol en la Arquitectura

Canal de Interacción

WhatsApp (@bot-whatsapp)

Interfaz conversacional directa mediante Baileys (conexión WebSocket vía QR).

Backend / API Bridge

Node.js + Express

Recepción de entradas de chat, manejo de estado conversacional y despacho HTTP.

Orquestador de Eventos

n8n

Motor de workflows que expone el Webhook HTTP y procesa la lógica de agenda.

Servicio de Calendario

Google Calendar API v3

Creación y sincronización de eventos de turnos en tiempo real mediante OAuth2.

Persistencia

MySQL / MariaDB

Almacenamiento relacional de pacientes, profesionales y turnos confirmados.

Manejo Temporal

Moment.js / Luxon

Tratamiento de franjas horarias, duraciones de consulta (45 min) y formatos de fecha.

Protocolos de Red

HTTP/REST, Webhooks, WebSockets

Comunicación entre cliente móvil, backend intermedio y APIs externas.

🏗️ Arquitectura del Sistema

[ Paciente vía WhatsApp ]
           │
           ▼  (WebSockets - Baileys)
 [ Node.js: @bot-whatsapp ]
           │
           ▼  1. HTTP POST (Webhook Request)
     [ n8n: Webhook Trigger ]
           │
    ┌──────┴─────────────────────────┐
    ▼                                ▼
 2. Google Calendar API           3. MySQL Database
 (Comprueba y crea evento)        (Persiste paciente y turno)
    │                                │
    └──────┬─────────────────────────┘
           ▼  4. HTTP Response (JSON con estado)
 [ Node.js: @bot-whatsapp ]
           │
           ▼  (Mensaje de confirmación)
[ Paciente vía WhatsApp ]


🗄️ Esquema de Base de Datos

profesionales: Almacena ID, nombre y especialidad médica.

pacientes: Almacena el número de WhatsApp (telefono), nombre, DNI y obra social.

turnos: Registra cada cita con clave foránea al paciente, al médico, marca temporal de inicio/fin (DATETIME), google_calendar_event_id y estado (CONFIRMADO, CANCELADO, ATENDIDO).

🚀 Puesta en Marcha

Prerrequisitos

Node.js (v18+)

MySQL / MariaDB

Instancia activa de n8n

Proyecto en Google Cloud con Google Calendar API habilitada y credenciales OAuth2