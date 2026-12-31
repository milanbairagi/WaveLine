from asgiref.sync import async_to_sync
from channels.db import database_sync_to_async
from channels.testing import WebsocketCommunicator
from django.contrib.auth import get_user_model
from django.test import TransactionTestCase
from rest_framework_simplejwt.tokens import AccessToken

from chats.consumers import ChatConsumer
from chats.models import Chat


class ChatConsumerTests(TransactionTestCase):
    def setUp(self):
        user_model = get_user_model()
        self.user_a = user_model.objects.create_user(username="user-a")
        self.user_b = user_model.objects.create_user(username="user-b")
        self.token_a = str(AccessToken.for_user(self.user_a))
        self.token_b = str(AccessToken.for_user(self.user_b))

    def test_connected_user_receives_messages_for_new_chat(self):
        async_to_sync(self._assert_new_chat_message_received)()

    async def _assert_new_chat_message_received(self):
        communicator_a = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")
        communicator_b = WebsocketCommunicator(ChatConsumer.as_asgi(), "/")

        try:
            connected, _ = await communicator_a.connect()
            self.assertTrue(connected)
            await communicator_a.send_json_to({"type": "auth", "token": self.token_a})
            await communicator_a.receive_json_from()

            chat_id = await self._create_chat()

            connected, _ = await communicator_b.connect()
            self.assertTrue(connected)
            await communicator_b.send_json_to({"type": "auth", "token": self.token_b})
            await communicator_b.receive_json_from()

            await communicator_b.send_json_to({
                "type": "chat_message",
                "chat_id": chat_id,
                "content": "Hello",
            })

            message_a = await communicator_a.receive_json_from()
            message_b = await communicator_b.receive_json_from()
            self.assertEqual(message_a["type"], "chat_message")
            self.assertEqual(message_a["message"]["content"], "Hello")
            self.assertEqual(message_b, message_a)
        finally:
            await communicator_a.disconnect()
            await communicator_b.disconnect()

    @database_sync_to_async
    def _create_chat(self):
        chat = Chat.objects.create()
        chat.participants.set([self.user_a, self.user_b])
        return chat.id
