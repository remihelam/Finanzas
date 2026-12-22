# Guía para instalar "Mis finanzas" (unos 20 minutos, una sola vez)

Vas a crear dos cuentas gratuitas:

- **GitHub**: aloja la app y le da una dirección web, por ejemplo `https://tuusuario.github.io/finanzas`.
- **Supabase**: guarda tus datos en la nube para que tu iPhone, tu iPad y tu computadora vean lo mismo.

Hazlo desde la **computadora**.

---

## Paso 1. Crear tu cuenta de GitHub

1. Entra a <https://github.com/signup>.
2. Escribe tu correo, una contraseña y un nombre de usuario. El usuario va a quedar en la dirección de la app, así que escoge uno corto, por ejemplo `remih`.
3. Confirma el código que te llega por correo.
4. Si te pregunta por un plan, escoge el **Free**.

## Paso 2. Crear tu proyecto en Supabase

1. Entra a <https://supabase.com/dashboard/sign-up> y elige **Continue with GitHub**. Así usas la cuenta que acabas de crear.
2. Toca **New project**:
   - **Name**: `finanzas`
   - **Database password**: toca *Generate a password* y guárdala en tus notas. La app no la usa, pero conviene tenerla.
   - **Region**: la más cercana a México, por ejemplo *East US (North Virginia)*.
   - Toca **Create new project** y espera uno o dos minutos.
3. **Crear las tablas**: en el menú de la izquierda abre **SQL Editor** y toca **New query**. Copia y pega todo el contenido del archivo `supabase/esquema.sql`, luego toca **Run**. Debe decir *Success. No rows returned*.
4. **Simplificar el inicio de sesión** (opcional, pero recomendado): abre **Authentication**, luego **Sign In / Providers** y después **Email**. Desactiva **Confirm email** y guarda. Así no tienes que confirmar el correo para entrar.
5. **Copiar tus datos de conexión**: toca el botón **Connect** de arriba, o entra a **Project Settings** y luego **API Keys**. Copia dos cosas:
   - **Project URL**: algo como `https://abcdxyz.supabase.co`
   - **anon public** (o *publishable*): una clave larga que empieza con `eyJ…` o `sb_publishable_…`

   Copia **solo** la clave *anon* o *publishable*. **Nunca** compartas la *service_role* ni la *secret*.

   **Mándame esas dos cosas por el chat.** Con ellas dejo la app conectada. La clave anon es pública por diseño: tus datos los protege tu contraseña y las reglas de seguridad que creó el paso 3.

## Paso 3. Publicar la app en GitHub

Hay dos opciones. La **A** es la más fácil.

**Opción A: me das acceso y yo la subo.** Conecta GitHub a Claude: en claude.ai entra a **Settings**, luego **Connectors** y después **GitHub**. Avísame y yo creo el repositorio, subo los archivos y activo la publicación.

**Opción B: la subes tú.**
1. En GitHub toca **+** y luego **New repository**.
   - **Repository name**: `finanzas`
   - Déjalo como **Public**. Esto es requisito de GitHub Pages gratis, y en el código no van tus datos personales.
   - Toca **Create repository**.
2. Toca **uploading an existing file**. Descomprime `finanzas-app.zip` y arrastra **todo su contenido** (no la carpeta). Después toca **Commit changes**.
3. Entra a **Settings** y luego **Pages**. En *Branch* elige `main` y la carpeta `/ (root)`, y toca **Save**.
4. En uno o dos minutos aparece arriba: *Your site is live at `https://tuusuario.github.io/finanzas/`*.

La dirección termina con el nombre del repositorio tal como está escrito en GitHub, con sus mayúsculas y minúsculas. Si el repositorio se llama `Finanzas`, la dirección es `https://tuusuario.github.io/Finanzas/`, y con minúscula marca error 404. Si le cambias el nombre, cambia también la dirección y hay que volver a instalar el ícono en cada dispositivo.

## Paso 4. Primer uso en la computadora

1. Abre la dirección de tu app.
2. Toca **Cargar un archivo con mis datos** y elige `mis-datos.json`, el archivo que te pasé. Trae tu sueldo, bonos, gastos fijos, tarjetas y metas.
3. Entra a **Ajustes** y luego a **Cuenta y sincronización**. Escribe tu correo y una contraseña, toca **crea tu cuenta** y después **Entrar**.
4. Abajo a la izquierda debe decir **Sincronizado**.
5. Para tenerla como app: en Chrome toca el ícono de instalar que sale en la barra de la dirección. En Safari abre el menú **Archivo** y elige **Agregar al Dock**.

## Paso 5. Instalarla en tu iPhone y tu iPad

1. Abre la dirección de la app en **Safari**. Tiene que ser Safari, no Chrome.
2. Toca el botón **Compartir** (el cuadro con la flecha) y luego **Agregar a pantalla de inicio**. Después toca **Agregar**.
3. Abre la app desde el ícono nuevo y toca **Ya la uso en otro dispositivo**.
4. Entra con **el mismo correo y contraseña**. Tus datos aparecen en unos segundos.

## Paso 6. Recordatorios

En el iPhone, desde **Safari** (no desde el ícono instalado), entra a **Ajustes**, luego **Recordatorios** y toca **Agregar a mi calendario**. Elige **Agregar todo**. Tendrás:

- Un aviso diario a las 21:30 para registrar tus gastos. La hora se puede cambiar.
- Un aviso el día 1 de cada mes para cerrar el mes.
- Un aviso dos días antes de la fecha de pago de cada tarjeta. Las fechas se anotan en **Pagos**, en **Por tarjeta**.
- Un aviso un día antes de cada gasto fijo que tenga día de pago.

---

## Uso diario (menos de 1 minuto)

- **Al gastar o cada noche**: toca **+**, escribe el monto, elige la categoría y con qué pagaste. Se guarda solo. En la computadora puedes usar la tecla **N**.
- **Cuando pagues la renta u otro gasto fijo**: en **Hoy**, en *Lo que sigue*, toca **Ya lo pagué**.
- **Cuando pagues una tarjeta**: en **Pagos**, abre la tarjeta y toca **Pagar o programar**.
- **Cuando te caiga la quincena o un bono**: en **Hoy**, en *Lo que sigue*, toca **Ya llegó**.
- **Al terminar el mes**: entra a **Ajustes** y luego a **Cierre de mes**, y anota cuánto tienes en cada cuenta.
- **Si te suben el sueldo o cambia un gasto**: entra a **Ajustes** y luego a **Sueldo y bonos** o a **Gastos fijos**.
- **Antes de una decisión grande** (otro trabajo, una compra a meses, dejar un gasto): pruébala en **Plan**, en **Simular**. Ahí nada cambia tus datos.

Funciona sin internet. Lo que registres se sincroniza al volver la conexión.
