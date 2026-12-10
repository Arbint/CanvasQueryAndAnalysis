from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import accounts, connection, courses, gradebook, students
from app.dependencies import close_canvas_clients


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await close_canvas_clients()


app = FastAPI(title="Canvas Query and Analysis", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)

app.include_router(connection.router, prefix="/api")
app.include_router(accounts.router, prefix="/api")
app.include_router(courses.router, prefix="/api")
app.include_router(students.router, prefix="/api")
app.include_router(gradebook.router, prefix="/api")


@app.get("/health")
async def health() -> dict:
    return {"status": "ok"}
