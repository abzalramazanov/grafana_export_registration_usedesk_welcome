import axios from "axios";
import { google } from "googleapis";
import dotenv from "dotenv";
import fs from "fs";
dotenv.config();

// === CONFIG ===
const grafanaUrl = process.env.GRAFANA_URL;
const grafanaKey = process.env.GRAFANA_API_KEY;
const sheetId = process.env.SHEET_ID;
const sheetDataRange = "grafana_export!A:D"; // Лист1
const sheetLogRange = "welcome_log!A:D"; // Лист2

// === GOOGLE AUTH ===
const auth = new google.auth.GoogleAuth({
  keyFile: "service_account.json",
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const sheets = google.sheets({ version: "v4", auth });

// === GRAFANA QUERY ===
const grafanaQuery = {
  queries: [
    {
      refId: "A",
      datasource: {
        uid: "fdk6lqw39jgn4f",
        type: "grafana-postgresql-datasource",
      },
      rawSql: `SELECT uc.bin_iin, uc.full_name, uc.phone, TO_CHAR(uc.created, 'YYYY-MM-DD') AS created_date
               FROM users_client uc
               WHERE uc.client_category_id IS NOT NULL
               AND uc.created >= DATE '2025-01-01'
               ORDER BY uc.created;`,
      format: "table",
    },
  ],
};

async function getGrafanaData() {
  const response = await axios.post(
    `${grafanaUrl}/api/ds/query`,
    grafanaQuery,
    {
      headers: {
        Authorization: `Bearer ${grafanaKey}`,
        "Content-Type": "application/json",
      },
    }
  );

  const frames = response.data.results.A.frames;
  if (!frames || !frames.length) return [];

  const schema = frames[0].schema.fields.map((f) => f.name);
  const rows = frames[0].data.values[0].map((_, i) =>
    schema.map((_, j) => frames[0].data.values[j][i])
  );

  return rows;
}

async function writeToGoogleSheet(rows) {
  await sheets.spreadsheets.values.clear({
    spreadsheetId: sheetId,
    range: sheetDataRange,
  });

  await sheets.spreadsheets.values.update({
    spreadsheetId: sheetId,
    range: sheetDataRange,
    valueInputOption: "RAW",
    requestBody: {
      values: [["bin_iin", "full_name", "phone", "created_date"], ...rows],
    },
  });

  console.log(`✅ Данные обновлены в Google Sheets (${rows.length} строк)`);
}

async function main() {
  console.log("🚀 Тянем данные из Grafana...");
  const rows = await getGrafanaData();

  if (!rows.length) {
    console.log("⚠️ Нет данных для выгрузки.");
    return;
  }

  await writeToGoogleSheet(rows);
  console.log("🎉 Готово!");
}

main().catch((err) => console.error("Ошибка:", err));
