import pytest
from pydantic import ValidationError

from app.schemas import ChatRequest
from app.security import create_access_token, decode_access_token, hash_password, verify_password


def test_password_hash_verifies_only_the_original_password() -> None:
    hashed_password = hash_password("correct horse battery staple")

    assert verify_password("correct horse battery staple", hashed_password)
    assert not verify_password("incorrect password", hashed_password)


def test_access_token_round_trip() -> None:
    subject = "user-123"

    assert decode_access_token(create_access_token(subject)) == subject


def test_invalid_access_token_is_rejected() -> None:
    assert decode_access_token("not-a-valid-token") is None


def test_chat_question_is_trimmed() -> None:
    request = ChatRequest(
        document_id="4ec79e36-4958-4bd0-a995-4f017b4386d5",
        question="  What is this about?  ",
    )

    assert request.question == "What is this about?"


def test_blank_chat_question_is_rejected() -> None:
    with pytest.raises(ValidationError):
        ChatRequest(
            document_id="4ec79e36-4958-4bd0-a995-4f017b4386d5",
            question="   ",
        )
