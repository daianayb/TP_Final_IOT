require('dotenv').config();
const { createBot, createProvider, createFlow, addKeyword, EVENTS, MemoryDB } = require('@builderbot/bot');
const { BaileysProvider } = require('@builderbot/provider-baileys');
const axios = require('axios');

// ================= CONFIGURACIÓN =================
const NUMERO_PRUEBA = (process.env.NUMERO_PRUEBA || '5493764986758').replace(/\D/g, '');
const ID_LID_PRUEBA = '85126386069690';

const URL_AGENDAR = process.env.N8N_URL_AGENDAR || 'http://127.0.0.1:5678/webhook/agendar-turno';
const URL_CONSULTAR = process.env.N8N_URL_CONSULTAR || 'http://127.0.0.1:5678/webhook/consultar-turnos';
const URL_DISPONIBILIDAD = process.env.N8N_URL_DISPONIBILIDAD || 'http://127.0.0.1:5678/webhook/disponibilidad';
const URL_CANCELAR = process.env.N8N_URL_CANCELAR || 'http://127.0.0.1:5678/webhook/cancelar-turno';
const PORT_BOT = process.env.PORT_API || 3001;

const PROFESIONALES_CONFIG = {
  1: {
    nombre: 'Dra. Laura Martínez',
    especialidad: 'Clínica General',
    diasAtencion: [1, 3, 5],
    horarios: ['09:00', '10:30', '16:00', '17:30']
  },
  2: {
    nombre: 'Dr. Carlos Benítez',
    especialidad: 'Odontología',
    diasAtencion: [2, 4],
    horarios: ['09:00', '10:30', '16:00', '17:30']
  },
  3: {
    nombre: 'Dra. Sofía Gómez',
    especialidad: 'Pediatría',
    diasAtencion: [1, 2, 3, 4, 5],
    horarios: ['15:00', '16:00', '17:00', '18:00']
  }
};

const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

const TEXTO_MENU =
  '👋 ¡Hola! Bienvenido al *Centro Médico San Martín*.\n\n' +
  'Responde con el *número de opción*:\n' +
  '1️⃣ Sacar un turno\n' +
  '2️⃣ Consultar mis turnos (por DNI)\n' +
  '3️⃣ Cancelar mi próximo turno\n\n' +
  '_(Escribe *menu* en cualquier paso para volver aquí)_';

function esUsuarioAutorizado(ctx) {
  const remitente = (ctx.from || '').replace(/\D/g, '');
  return remitente === NUMERO_PRUEBA || remitente === ID_LID_PRUEBA;
}

// ================= FLUJO ÚNICO CON MÁQUINA DE ESTADOS =================
const flujoUnico = addKeyword(EVENTS.WELCOME)
  .addAction(async (ctx, { state, flowDynamic, endFlow }) => {
    if (!esUsuarioAutorizado(ctx)) return endFlow();

    const texto = ctx.body.trim();
    const textoMin = texto.toLowerCase();
    const pasoActual = state.get('paso') || 'MENU';

    // Comando global de reinicio
    if (['menu', 'menú', 'inicio', 'salir'].includes(textoMin)) {
      await state.clear();
      await state.update({ paso: 'MENU' });
      await flowDynamic(TEXTO_MENU);
      return;
    }

    // ---------- PASO 0: MENÚ PRINCIPAL ----------
    if (pasoActual === 'MENU') {
      if (texto === '1' || textoMin.includes('sacar') || textoMin.includes('turno')) {
        await state.update({ paso: 'NOMBRE', telefono: NUMERO_PRUEBA });
        await flowDynamic('👤 Por favor, escribe tu *Nombre y Apellido*:');
      } else if (texto === '2' || textoMin.includes('consultar')) {
        await state.update({ paso: 'CONSULTAR_DNI' });
        await flowDynamic('🪪 Escribe tu *DNI* (7 u 8 dígitos, sin puntos) para buscar tus turnos:');
      } else if (texto === '3' || textoMin.includes('cancelar')) {
        await state.update({ paso: 'CANCELAR_DNI' });
        await flowDynamic('🪪 Escribe tu *DNI* (sin puntos) para cancelar tu próximo turno activo:');
      } else {
        await flowDynamic(TEXTO_MENU);
      }
      return;
    }

    // ---------- PASO 1: NOMBRE Y APELLIDO ----------
    if (pasoActual === 'NOMBRE') {
      if (texto.length < 3) {
        await flowDynamic('⚠️ Ingresa un nombre y apellido válido (mínimo 3 letras):');
        return;
      }
      await state.update({ paciente: texto, paso: 'DNI' });
      await flowDynamic(`Gracias, *${texto}*.\n\n🪪 Ahora ingresa tu *DNI* (7 u 8 dígitos, sin puntos):`);
      return;
    }

    // ---------- PASO 2: DNI ----------
    if (pasoActual === 'DNI') {
      const dniLimpio = texto.replace(/\D/g, '');
      if (!/^\d{7,8}$/.test(dniLimpio)) {
        await flowDynamic('⚠️ El DNI debe tener *7 u 8 dígitos numéricos*. Intenta nuevamente:');
        return;
      }
      await state.update({ dni: dniLimpio, paso: 'ESPECIALIDAD' });
      await flowDynamic(
        '🩺 Elige la *especialidad médica* escribiendo su número:\n\n' +
        '1️⃣ *Clínica General* — Dra. Laura Martínez (Lun, Mié, Vie)\n' +
        '2️⃣ *Odontología* — Dr. Carlos Benítez (Mar, Jue)\n' +
        '3️⃣ *Pediatría* — Dra. Sofía Gómez (Lun a Vie)'
      );
      return;
    }

    // ---------- PASO 3: ESPECIALIDAD Y CONSULTA DE DISPONIBILIDAD ----------
    if (pasoActual === 'ESPECIALIDAD') {
      const idProf = parseInt(texto);
      const prof = PROFESIONALES_CONFIG[idProf];
      if (!prof) {
        await flowDynamic('⚠️ Opción inválida. Responde *1*, *2* o *3*:');
        return;
      }

      await flowDynamic(`⏳ Consultando días disponibles con *${prof.nombre}*...`);

      let turnosOcupados = [];
      try {
        const res = await axios.post(URL_DISPONIBILIDAD, { id_profesional: idProf });
        turnosOcupados = Array.isArray(res.data?.ocupados) ? res.data.ocupados : [];
      } catch (err) {
        console.error('Error consultando disponibilidad en n8n:', err.message);
      }

      const diasDisponibles = [];
      const ahora = new Date();
      const hoyISO = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
      const horaActualStr = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;

      let cursor = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
      let revisados = 0;

      while (diasDisponibles.length < 8 && revisados < 45) {
        revisados++;
        const diaSemana = cursor.getDay();
        if (prof.diasAtencion.includes(diaSemana)) {
          const anio = cursor.getFullYear();
          const mes = String(cursor.getMonth() + 1).padStart(2, '0');
          const dia = String(cursor.getDate()).padStart(2, '0');
          const fechaISO = `${anio}-${mes}-${dia}`;

          const ocupadosEseDia = turnosOcupados
            .filter(t => t.fecha === fechaISO)
            .map(t => t.hora);

          let libres = prof.horarios.filter(h => !ocupadosEseDia.includes(h));
          if (fechaISO === hoyISO) {
            libres = libres.filter(h => h > horaActualStr);
          }

          if (libres.length > 0) {
            diasDisponibles.push({
              fechaISO,
              etiqueta: `${DIAS_SEMANA[diaSemana]} ${dia}/${mes}/${anio} (${libres.length} libres)`,
              horarios: libres
            });
          }
        }
        cursor.setDate(cursor.getDate() + 1);
      }

      if (diasDisponibles.length === 0) {
        await state.clear();
        await state.update({ paso: 'MENU' });
        await flowDynamic('😔 No hay turnos disponibles en los próximos días.\n\n' + TEXTO_MENU);
        return;
      }

      await state.update({
        id_profesional: idProf,
        especialidad: prof.especialidad,
        medico: prof.nombre,
        diasDisponibles,
        paso: 'FECHA'
      });

      const listaDias = diasDisponibles
        .map((d, idx) => `*${idx + 1}.* ${d.etiqueta}`)
        .join('\n');

      await flowDynamic(`📅 Selecciona el *número del día disponible*:\n\n${listaDias}`);
      return;
    }

    // ---------- PASO 4: SELECCIÓN DE FECHA ----------
    if (pasoActual === 'FECHA') {
      const diasDisponibles = state.get('diasDisponibles') || [];
      const indice = parseInt(texto) - 1;
      const diaElegido = diasDisponibles[indice];

      if (!diaElegido) {
        await flowDynamic(`⚠️ Elige un número válido entre *1* y *${diasDisponibles.length}*:`);
        return;
      }

      await state.update({
        fecha: diaElegido.fechaISO,
        horariosLibres: diaElegido.horarios,
        paso: 'HORA'
      });

      const listaHoras = diaElegido.horarios
        .map((h, idx) => `*${idx + 1}.* ${h} hs`)
        .join('\n');

      await flowDynamic(`⏰ Horarios libres para el *${diaElegido.fechaISO}* (elige un número):\n\n${listaHoras}`);
      return;
    }

    // ---------- PASO 5: SELECCIÓN DE HORA ----------
    if (pasoActual === 'HORA') {
      const horariosLibres = state.get('horariosLibres') || [];
      const indice = parseInt(texto) - 1;
      const horaElegida = horariosLibres[indice];

      if (!horaElegida) {
        await flowDynamic(`⚠️ Elige un número válido entre *1* y *${horariosLibres.length}*:`);
        return;
      }

      await state.update({ hora: horaElegida, paso: 'CONFIRMAR' });
      const datos = state.getMyState();

      await flowDynamic(
        '📋 *Revisa los datos de tu turno:*\n\n' +
        `👤 *Paciente:* ${datos.paciente}\n` +
        `🪪 *DNI:* ${datos.dni}\n` +
        `🩺 *Especialidad:* ${datos.especialidad} (${datos.medico})\n` +
        `📅 *Fecha:* ${datos.fecha}\n` +
        `⏰ *Hora:* ${datos.hora} hs\n\n` +
        'Responde *1* para ✅ *Confirmar* o *2* para ❌ *Cancelar*.'
      );
      return;
    }

    // ---------- PASO 6: CONFIRMAR Y GUARDAR EN N8N ----------
    if (pasoActual === 'CONFIRMAR') {
      if (texto === '2' || textoMin === 'no' || textoMin === 'cancelar') {
        await state.clear();
        await state.update({ paso: 'MENU' });
        await flowDynamic('❌ Operación cancelada.\n\n' + TEXTO_MENU);
        return;
      }

      if (texto !== '1' && textoMin !== 'si' && textoMin !== 'sí' && textoMin !== 'confirmar') {
        await flowDynamic('Responde *1* para ✅ Confirmar o *2* para ❌ Cancelar.');
        return;
      }

      const datos = state.getMyState();
      await flowDynamic('⏳ Registrando tu turno en n8n, PostgreSQL y Google Calendar...');

      try {
        const res = await axios.post(URL_AGENDAR, {
          paciente: datos.paciente,
          dni: datos.dni,
          telefono: datos.telefono,
          id_profesional: datos.id_profesional,
          especialidad: datos.especialidad,
          fecha: datos.fecha,
          hora: datos.hora
        });
        await flowDynamic(res.data?.mensaje || '✅ ¡Turno confirmado exitosamente!');
      } catch (err) {
        console.error('Error al agendar en n8n:', err.message);
        await flowDynamic('❌ Ocurrió un error al registrar el turno. Intenta nuevamente.');
      }

      await state.clear();
      await state.update({ paso: 'MENU' });
      await flowDynamic('¿Deseas realizar otra gestión?\n\n' + TEXTO_MENU);
      return;
    }

    // ---------- FLUJO CONSULTAR POR DNI ----------
    if (pasoActual === 'CONSULTAR_DNI') {
      const dniLimpio = texto.replace(/\D/g, '');
      if (!/^\d{7,8}$/.test(dniLimpio)) {
        await flowDynamic('⚠️ Ingresa un DNI válido de *7 u 8 dígitos*:');
        return;
      }

      await flowDynamic('🔍 Buscando tus turnos en la base de datos...');
      try {
        const res = await axios.post(URL_CONSULTAR, { dni: dniLimpio });
        await flowDynamic(res.data?.mensaje || 'ℹ️ No se encontraron turnos próximos para ese DNI.');
      } catch (err) {
        console.error('Error consultando en n8n:', err.message);
        await flowDynamic('❌ Error al consultar turnos con el servidor.');
      }

      await state.clear();
      await state.update({ paso: 'MENU' });
      await flowDynamic('¿Deseas realizar otra gestión?\n\n' + TEXTO_MENU);
      return;
    }

    // ---------- FLUJO CANCELAR POR DNI ----------
    if (pasoActual === 'CANCELAR_DNI') {
      const dniLimpio = texto.replace(/\D/g, '');
      if (!/^\d{7,8}$/.test(dniLimpio)) {
        await flowDynamic('⚠️ Ingresa un DNI válido de *7 u 8 dígitos*:');
        return;
      }

      await flowDynamic('🗑️ Procesando cancelación en PostgreSQL y Google Calendar...');
      try {
        const res = await axios.post(URL_CANCELAR, { dni: dniLimpio });
        await flowDynamic(res.data?.mensaje || 'ℹ️ No se encontraron turnos activos para cancelar.');
      } catch (err) {
        console.error('Error cancelando en n8n:', err.message);
        await flowDynamic('❌ Error al procesar la cancelación en el servidor.');
      }

      await state.clear();
      await state.update({ paso: 'MENU' });
      await flowDynamic('¿Deseas realizar otra gestión?\n\n' + TEXTO_MENU);
      return;
    }
  });

// ================= INICIALIZACIÓN DEL BOT Y SERVIDOR HTTP =================
const main = async () => {
  const adapterDB = new MemoryDB();
  const adapterFlow = createFlow([flujoUnico]);

  const adapterProvider = createProvider(BaileysProvider, {
    usePairingCode: false,
    version: [2, 3000, 1027934701],
    browser: ['CentroMedicoIoT', 'Chrome', '120.0.0']
  });

  const { httpServer } = await createBot({
    flow: adapterFlow,
    provider: adapterProvider,
    database: adapterDB
  });

  adapterProvider.server.post('/enviar-whatsapp', async (req, res) => {
    try {
      const { telefono, mensaje } = req.body || {};
      if (!telefono || !mensaje) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Falta telefono o mensaje' }));
      }

      const numeroLimpio = telefono.replace(/\D/g, '');
      await adapterProvider.sendMessage(numeroLimpio, mensaje, {});

      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ status: 'ENVIADO', destino: numeroLimpio }));
    } catch (error) {
      console.error('Error enviando recordatorio WhatsApp:', error);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'No se pudo enviar el mensaje' }));
    }
  });

  httpServer(+PORT_BOT);
  console.log(`✅ Bot BuilderBot listo en puerto ${PORT_BOT}`);
  console.log(`🔒 MODO PRUEBA ACTIVO: Solo responderá al contacto ${NUMERO_PRUEBA}`);
};

main();