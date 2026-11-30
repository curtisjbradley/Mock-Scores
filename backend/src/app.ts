import app from "./appService";

const port = Number(process.env.PORT) || 3000;

app.listen(port, "127.0.0.1", 1000, () => {
  console.log(`Listening on port ${port}`);
});
