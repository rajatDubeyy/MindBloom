import os
import uuid
import time
import tempfile
import requests
import json
from pathlib import Path
from datetime import datetime
from typing import List, Dict, Optional

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

import speech_recognition as sr
from deep_translator import GoogleTranslator
from gtts import gTTS
from langdetect import detect
from pymongo import MongoClient
import os

from dotenv import load_dotenv

# Langchain and ChromaDB imports
# Langchain and ChromaDB imports
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_chroma import Chroma
from langchain_community.document_loaders import TextLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter

# Load environment variables
load_dotenv()

# Get API key from environment
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"

# MongoDB connection for journal context
try:
    MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017")
    mongo_client = MongoClient(MONGO_URI)
    db = mongo_client["TriFocus"]
    journal_collection = db["journalentries"]
    print("Connected to MongoDB for journal context")
except Exception as e:
    print(f"MongoDB connection warning: {e}")
    journal_collection = None

app = FastAPI(title="TriFocus AI Chatbot", description="AI-powered  health assistant")

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Audio files directory
UPLOAD_DIR = Path("audio_files")
UPLOAD_DIR.mkdir(exist_ok=True)

# ChromaDB Configuration
CHROMA_DIR = Path("./medichain_chroma_db")
CHROMA_DIR.mkdir(exist_ok=True)

# Embedding model
EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"

# Health data file
HEALTH_DATA_FILE = "health.txt"

# Pydantic Models
class QueryModel(BaseModel):
    message: str
    user_id: Optional[str] = None
    language: Optional[str] = "en"

class SymptomAnalysisModel(BaseModel):
    symptoms: List[str]
    age: Optional[int] = None
    gender: Optional[str] = None
    medical_history: Optional[List[str]] = []
    duration: Optional[str] = None
    severity: Optional[str] = None

class HealthProfileModel(BaseModel):
    user_id: str
    age: int
    gender: str
    medical_history: List[str]
    allergies: List[str]
    current_medications: List[str]

class DiagnosisResponse(BaseModel):
    possible_conditions: List[str]
    recommendations: List[str]
    urgency_level: str
    next_steps: List[str]

def load_and_store_medical_data(data_file=HEALTH_DATA_FILE):
    """
    Load and store medical data from health.txt file in ChromaDB vector store
    """
    try:
        embeddings = HuggingFaceEmbeddings(model_name=EMBEDDING_MODEL)
        
        if not os.path.exists(data_file):
            print(f"Warning: {data_file} not found. Creating empty vector store.")
            # Create empty vector store
            db = Chroma(
                persist_directory=str(CHROMA_DIR), 
                embedding_function=embeddings,
                collection_name="medical_knowledge"
            )
            return db
            
        loader = TextLoader(data_file, encoding='utf-8')
        docs = loader.load()
        
        # Split documents into chunks for better retrieval
        text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=800,
            chunk_overlap=100,
            separators=["\n\n", "\n", ".", "!", "?", ",", " ", ""]
        )
        texts = text_splitter.split_documents(docs)
        
        # Create ChromaDB
        db = Chroma.from_documents(
            texts, 
            embeddings, 
            persist_directory=str(CHROMA_DIR),
            collection_name="medical_knowledge"
        )
        print(f"Successfully loaded {len(texts)} chunks from {data_file}")
        return db
    except Exception as e:
        print(f"Error loading medical data: {e}")
        embeddings = HuggingFaceEmbeddings(model_name=EMBEDDING_MODEL)
        return Chroma(
            persist_directory=str(CHROMA_DIR), 
            embedding_function=embeddings,
            collection_name="medical_knowledge"
        )
try:
    embeddings = HuggingFaceEmbeddings(model_name=EMBEDDING_MODEL)
    vectorstore = Chroma(
        persist_directory=str(CHROMA_DIR), 
        embedding_function=embeddings,
        collection_name="medical_knowledge"
    )
    print("Loaded existing medical vector store")
except Exception as e:
    print(f"Creating new medical vector store: {e}")
    vectorstore = load_and_store_medical_data()
    print("Loaded existing medical vector store")
except:
    print("Creating new medical vector store")
    vectorstore = load_and_store_medical_data()

def detect_language(text):
    """Detect language of the input text."""
    try:
        detected_lang = detect(text)
        # Map common language codes
        lang_mapping = {
            'hi': 'hi',  # Hindi
            'es': 'es',  # Spanish
            'fr': 'fr',  # French
            'de': 'de',  # German
            'it': 'it',  # Italian
            'pt': 'pt',  # Portuguese
            'ru': 'ru',  # Russian
            'ja': 'ja',  # Japanese
            'ko': 'ko',  # Korean
            'zh': 'zh',  # Chinese
            'ar': 'ar',  # Arabic
        }
        return lang_mapping.get(detected_lang, 'en')
    except:
        return 'en'

def get_translator(target_lang='en'):
    """Get a translator for the specified target language."""
    return GoogleTranslator(source='auto', target=target_lang)

def text_to_speech(text, lang='en'):
    """Convert text to speech and save as an audio file."""
    try:
        # Generate unique filename
        audio_filename = f"medichain_{uuid.uuid4()}.mp3"
        filepath = UPLOAD_DIR / audio_filename
        
        # Limit text length for TTS
        tts_text = text[:800] if len(text) > 800 else text
        
        # Use gTTS for text-to-speech
        tts = gTTS(text=tts_text, lang=lang, slow=False)
        tts.save(str(filepath))
        
        return audio_filename
    except Exception as e:
        print(f"Text-to-speech error: {e}")
        return None

def retrieve_medical_context(query, top_k=5):
    """
    Retrieve relevant medical context from ChromaDB
    """
    try:
        # Retrieve top k most similar medical documents
        docs = vectorstore.similarity_search(query, k=top_k)
        
        # Combine retrieved documents into context
        context = "\n\n".join([doc.page_content for doc in docs])
        return context
    except Exception as e:
        print(f"Medical context retrieval error: {e}")
        return ""

def get_user_journal_context(user_id: str) -> str:
    """
    Fetch the last 7 journal entries for a user from MongoDB and format
    them as a context string for the chatbot system prompt.
    """
    try:
        if not journal_collection or not user_id:
            return ""
        
        from bson import ObjectId
        try:
            oid = ObjectId(user_id)
        except Exception:
            return ""

        entries = list(
            journal_collection.find(
                {"userId": oid},
                {"entryText": 1, "aiMood": 1, "aiRiskLevel": 1, "aiEmotions": 1, "createdAt": 1, "moodScore": 1}
            ).sort("createdAt", -1).limit(7)
        )

        if not entries:
            return ""

        lines = ["\n=== User's Recent Journal History (last 7 entries) ==="]
        mood_labels = ['Very Low', 'Low', 'Neutral', 'Good', 'Great']
        for e in entries:
            date_str = e.get("createdAt", "").strftime("%Y-%m-%d") if hasattr(e.get("createdAt"), "strftime") else str(e.get("createdAt", ""))[:10]
            mood = e.get("aiMood", "unknown")
            risk = e.get("aiRiskLevel", "low")
            emotions_list = e.get("aiEmotions") or []
            emotions = ", ".join(emotions_list) if emotions_list else "none detected"
            score_idx = e.get("moodScore", 2)
            score_label = mood_labels[score_idx] if 0 <= score_idx <= 4 else "Neutral"
            snippet = e.get("entryText", "")[:150].replace("\n", " ")
            lines.append(f"- [{date_str}] Self-rated mood: {score_label} | AI mood: {mood} | Risk: {risk} | Emotions: {emotions}")
            lines.append(f"  Entry snippet: \"{snippet}...\"")
        lines.append("===")
        return "\n".join(lines)
    except Exception as ex:
        print(f"Journal context fetch error: {ex}")
        return ""

def generate_medical_response(message, context="", user_profile=None, journal_context=""):
    """Generate a medical response using Groq API with medical context."""
    try:
        # Prepare headers
        headers = {
            "Authorization": f"Bearer {GROQ_API_KEY}",
            "Content-Type": "application/json"
        }
        
        # Enhanced medical + mental wellness prompt with journal context
        system_prompt = """You are MindBloom AI, a compassionate mental health and wellness assistant.

IMPORTANT GUIDELINES:
- Provide empathetic, personalized guidance based on the user's recent journal history if available
- When journal data shows high/crisis risk levels, always recommend professional help immediately
- Identify patterns across journal entries (e.g., recurring anxiety, improving mood trends)
- Offer practical, specific coping strategies tailored to detected emotions
- For crisis-level journal entries, prominently display crisis helpline resources
- Be warm, supportive, and non-judgmental at all times
- Never dismiss or minimize the user's feelings

Crisis resources to mention when relevant:
  iCall: 9152987821 | AASRA: 9820466627 | Vandrevala Foundation: 1860-2662-345 (24x7) | Emergency: 112"""

        # Prepare comprehensive prompt
        user_context = ""
        if user_profile:
            user_context = f"Patient Context: Age: {user_profile.get('age', 'N/A')}, Gender: {user_profile.get('gender', 'N/A')}, Medical History: {user_profile.get('medical_history', [])}"
        
        full_prompt = f"""Medical Knowledge Base Context:
{context}

{user_context}

{journal_context}

User Message: {message}

Please provide a thoughtful, personalized response. If journal history is present, reference it to give context-aware mental health guidance.
Respond naturally and professionally."""

        # Prepare payload
        payload = {
            "model": "llama-3.3-70b-versatile",
            "messages": [
                {
                    "role": "system",
                    "content": system_prompt
                },
                {
                    "role": "user",
                    "content": full_prompt
                }
            ],
            "temperature": 0.3,  # Lower temperature for more consistent medical responses
            "max_tokens": 1500
        }
        
        # Make the request
        response = requests.post(GROQ_API_URL, headers=headers, json=payload, timeout=30)
        response.raise_for_status()
        
        # Parse the response
        result = response.json()
        return result["choices"][0]["message"]["content"]
    except Exception as e:
        print(f"Groq API error: {e}")
        return "I apologize, but I'm experiencing technical difficulties. Please consult with a healthcare professional for your medical concerns."

def analyze_symptoms(symptoms_data: SymptomAnalysisModel):
    """Analyze symptoms and provide medical insights"""
    symptoms_text = ", ".join(symptoms_data.symptoms)
    context_query = f"symptoms: {symptoms_text} age: {symptoms_data.age} gender: {symptoms_data.gender}"
    
    # Retrieve relevant medical context
    context = retrieve_medical_context(context_query, top_k=7)
    
    # Create detailed query for analysis
    detailed_query = f"""
    Patient presents with the following symptoms: {symptoms_text}
    Age: {symptoms_data.age or 'Not specified'}
    Gender: {symptoms_data.gender or 'Not specified'}
    Duration: {symptoms_data.duration or 'Not specified'}
    Severity: {symptoms_data.severity or 'Not specified'}
    Medical History: {', '.join(symptoms_data.medical_history) if symptoms_data.medical_history else 'None reported'}
    
    Please provide a comprehensive symptom analysis.
    """
    
    # Generate medical response
    response = generate_medical_response(detailed_query, context)
    
    return response

@app.post("/chat")
async def medical_chat(query: QueryModel):
    """
    Process medical chat messages with translation and text-to-speech support.
    """
    try:
        # Detect language of input
        detected_lang = detect_language(query.message)
        
        # Translate to English for processing if needed
        english_message = query.message
        if detected_lang != 'en':
            try:
                translator = GoogleTranslator(source=detected_lang, target='en')
                english_message = translator.translate(query.message)
            except Exception as e:
                print(f"Translation error: {e}")
        
        # Retrieve medical context from health.txt
        context = retrieve_medical_context(english_message)
        
        # Get user journal context from MongoDB
        journal_context = ""
        if query.user_id:
            journal_context = get_user_journal_context(query.user_id)
        
        # Generate medical response
        response_text = generate_medical_response(english_message, context, journal_context=journal_context)
        
        # Translate response back if needed
        final_response = response_text
        if detected_lang != 'en':
            try:
                translator = GoogleTranslator(source='en', target=detected_lang)
                final_response = translator.translate(response_text)
            except Exception as e:
                print(f"Response translation error: {e}")
                final_response = response_text
        
        # Convert to speech
        audio_filename = text_to_speech(final_response, detected_lang)
        
        return {
            "text_response": final_response,
            "english_response": response_text,
            "audio_file_path": audio_filename,
            "detected_language": detected_lang,
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        print(f"Medical chat error: {e}")
        return {
            "error": str(e),
            "text_response": "I apologize for the technical issue. Please consult a healthcare professional for medical advice.",
            "audio_file_path": None,
            "detected_language": "en"
        }

@app.post("/symptom-analysis")
async def symptom_analysis(symptoms: SymptomAnalysisModel):
    """
    Advanced symptom analysis endpoint
    """
    try:
        analysis_result = analyze_symptoms(symptoms)
        
        return {
            "analysis": analysis_result,
            "timestamp": datetime.now().isoformat(),
            "symptoms_analyzed": symptoms.symptoms,
            "recommendation": "Please consult with a healthcare professional for proper diagnosis and treatment."
        }
    except Exception as e:
        print(f"Symptom analysis error: {e}")
        return {
            "error": str(e),
            "analysis": "Unable to analyze symptoms at this time. Please consult a healthcare professional.",
            "timestamp": datetime.now().isoformat()
        }

@app.post("/voice-input")
async def process_medical_voice(file: UploadFile = File(...)):
    """
    Process medical voice input, transcribe, and generate a response.
    """
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.wav')
    try:
        # Save uploaded audio file
        content = await file.read()
        temp_file.write(content)
        temp_file.close()

        # Initialize speech recognizer
        recognizer = sr.Recognizer()
        with sr.AudioFile(temp_file.name) as source:
            recognizer.adjust_for_ambient_noise(source, duration=1)
            audio = recognizer.record(source)
        
        # Attempt transcription with multiple languages
        transcribed_text = ""
        detected_lang = 'en'
        
        # Try different languages for transcription
        languages_to_try = ['en-US', 'hi-IN', 'es-ES', 'fr-FR']
        
        for lang in languages_to_try:
            try:
                transcribed_text = recognizer.recognize_google(audio, language=lang)
                detected_lang = lang.split('-')[0]
                break
            except:
                continue
        
        if not transcribed_text:
            raise Exception("Could not transcribe audio")

        # Retrieve medical context
        context = retrieve_medical_context(transcribed_text)

        # Generate medical response
        response_text = generate_medical_response(transcribed_text, context)
        
        # Translate if needed
        if detected_lang != 'en':
            try:
                translator = GoogleTranslator(source='en', target=detected_lang)
                response_text = translator.translate(response_text)
            except Exception as e:
                print(f"Translation error: {e}")

        # Convert to speech
        audio_filename = text_to_speech(response_text, detected_lang)

        return {
            "transcribed_text": transcribed_text,
            "text_response": response_text,
            "audio_file_path": audio_filename,
            "detected_language": detected_lang,
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        print(f"Voice processing error: {e}")
        return {
            "error": str(e),
            "text_response": "I couldn't process your voice input. Please try again or consult a healthcare professional.",
            "audio_file_path": None,
            "detected_language": "en"
        }
    finally:
        # Clean up temporary file
        if os.path.exists(temp_file.name):
            os.unlink(temp_file.name)

@app.get("/audio/{filename}")
async def get_audio(filename: str):
    """
    Retrieve audio files.
    """
    file_path = UPLOAD_DIR / filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")
    return FileResponse(str(file_path))

@app.post("/update-medical-database")
async def update_medical_database(file: UploadFile = File(...)):
    """
    Update the medical ChromaDB with a new health.txt file
    """
    try:
        # Save uploaded file
        temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.txt')
        content = await file.read()
        temp_file.write(content)
        temp_file.close()

        # Reload database with new medical file
        global vectorstore
        vectorstore = load_and_store_medical_data(temp_file.name)

        # Clean up temporary file
        os.unlink(temp_file.name)

        return {"status": "Medical database updated successfully", "timestamp": datetime.now().isoformat()}
    except Exception as e:
        print(f"Medical database update error: {e}")
        return {"error": str(e)}

@app.get("/health-check")
async def health_check():
    """
    Health check endpoint for the MediChain AI service
    """
    return {
        "status": "healthy",
        "service": "MediChain AI Chatbot",
        "version": "1.0.0",
        "timestamp": datetime.now().isoformat()
    }

@app.get("/")
async def root():
    """
    Root endpoint with API information
    """
    return {
        "message": "Welcome to MediChain AI - Your AI-powered medical assistant",
        "version": "1.0.0",
        "endpoints": {
            "chat": "/chat - Medical chat interface",
            "symptom_analysis": "/symptom-analysis - Advanced symptom analysis",
            "voice_input": "/voice-input - Voice-based medical queries",
            "health_check": "/health-check - Service health status"
        }
    }

if __name__ == "__main__":
    import uvicorn
    print("Starting MediChain AI Chatbot Service...")
    print(f"Medical data file: {HEALTH_DATA_FILE}")
    print(f"ChromaDB directory: {CHROMA_DIR}")
    uvicorn.run(app, host="0.0.0.0", port=8000)

    #  uvicorn main:app --host 0.0.0.0 --port 8000 --reload