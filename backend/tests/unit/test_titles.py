from app.agents.titles import clean_title


def test_clean_title_strips_noise():
    assert clean_title('"Kafka Saga Overview."') == "Kafka Saga Overview"
    assert clean_title("Title: Auth token rotation\nextra line") == "Auth token rotation"
    assert clean_title("<think>hmm</think>\n\n**Deploy Pipeline**") == "Deploy Pipeline"
    assert clean_title("") == ""
    assert len(clean_title("word " * 40)) <= 60
