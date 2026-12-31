from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken


class CurrentUserProfileTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="profile-user",
            password="test-password",
            first_name="Old",
        )
        self.url = "/api/accounts/me/"
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.user)}"
        )

    def test_profile_returns_editable_user_fields_without_password(self):
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data,
            {
                "id": self.user.id,
                "username": "profile-user",
                "first_name": "Old",
                "last_name": "",
                "email": "",
                "phone_number": None,
            },
        )
        self.assertNotIn("password", response.data)

    def test_profile_patch_updates_current_user(self):
        response = self.client.patch(
            self.url,
            {"first_name": "New", "phone_number": "555-0100"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, "New")
        self.assertEqual(self.user.phone_number, "555-0100")

    def test_profile_requires_authentication(self):
        self.client.credentials()

        response = self.client.patch(self.url, {"first_name": "New"}, format="json")

        self.assertEqual(response.status_code, 401)
